import Foundation
import Testing

@testable import SchoolCore

private final class FakeVault: TokenVault, @unchecked Sendable {
    private let lock = NSLock()
    private var token: SchoolToken?
    func read() throws -> SchoolToken? { lock.withLock { token } }
    func store(_ token: SchoolToken?) throws { lock.withLock { self.token = token } }
}
private actor Responder {
    var refreshed = 0
    var requests = 0
    let response = Data(
        #"{"userType":"parent","userUID":"p","personID":"p","children":[{"id":"c1","displayName":"Student 1"},{"id":"c2","displayName":"Student 2"}]}"#
            .utf8)
    func serve(_ r: URLRequest) async throws -> (Data, Int) {
        #expect(r.url?.host == "aplikace.skolaonline.cz")
        #expect(r.url?.scheme == "https")
        let path = try #require(r.url?.path)
        requests += 1
        if path.hasSuffix("/connect/token") {
            #expect(r.httpMethod == "POST")
            let body = String(decoding: try #require(r.httpBody), as: UTF8.self)
            if body.contains("grant_type=password") {
                #expect(body.contains("password=a%26b%3Dc%2B%23%20%25"))
                #expect(!body.contains("a&b=c+# %"))
                #expect(body.contains("username=%C5%BE%C3%A1k"))
                return (
                    Data(#"{"access_token":"sample","refresh_token":"sample-refresh","expires_in":900}"#.utf8),
                    200
                )
            }
            #expect(body.contains("grant_type=refresh_token"))
            #expect(!body.contains("password"))
            refreshed += 1
            try await Task.sleep(for: .milliseconds(20))
            return (
                Data(#"{"access_token":"fresh","refresh_token":"new-local-only","expires_in":900}"#.utf8), 200
            )
        }
        #expect(r.httpMethod == "GET")
        let auth = r.value(forHTTPHeaderField: "Authorization")
        if path.hasSuffix("/user") { return (response, 200) }
        if auth == "Bearer sample" { return (Data(), 401) }
        #expect(auth == "Bearer fresh")
        return (Data("{}".utf8), 200)
    }
}
@Test func oauthEncodingSingleFlightAndSignOut() async throws {
    let vault = FakeVault()
    let mock = Responder()
    let service = SchoolService(vault: vault, send: { r in try await mock.serve(r) })
    let profile = try await service.signIn("žák", "a&b=c+# %")
    #expect(profile.students.count == 2)
    #expect(try vault.read()?.access == "sample")
    await #expect(throws: SchoolError.invalidStudent) { try await service.read(.tasks("not-in-profile", 1)) }
    async let a = service.read(.tasks("c1", 1))
    async let b = service.read(.tasks("c2", 1))
    async let c = service.read(.periods("c2"))
    _ = try await (a, b, c)
    #expect(await mock.refreshed == 1)
    #expect(try vault.read()?.refresh == "new-local-only")
    try await service.signOut()
    #expect(try vault.read() == nil)
    await #expect(throws: SchoolError.invalidStudent) { try await service.read(.periods("c2")) }
}
@Test func logoutWhileRenewingCannotRestoreCredentials() async throws {
    let vault = FakeVault()
    let mock = Responder()
    let service = SchoolService(vault: vault, send: { r in try await mock.serve(r) })
    _ = try await service.signIn("žák", "a&b=c+# %")
    let background = Task { try await service.read(.tasks("c1", 1)) }
    for _ in 0..<100 {
        if await mock.refreshed > 0 { break }
        try await Task.sleep(for: .milliseconds(1))
    }
    try await service.signOut()
    _ = await background.result
    #expect(try vault.read() == nil)
}
@Test func failedLoginAndErrorRedaction() async throws {
    let vault = FakeVault()
    let service = SchoolService(
        vault: vault,
        send: { _ in
            (
                Data(#"{"error":"invalid_grant","error_description":"server detail must not be echoed"}"#.utf8),
                400
            )
        })
    await #expect(throws: SchoolError.login) { try await service.signIn("demo", "invalid") }
    #expect(try vault.read() == nil)
    let refused = SchoolService(vault: vault, send: { _ in (Data(#"{"error":"invalid_client"}"#.utf8), 400) })
    await #expect(throws: SchoolError.client) { try await refused.signIn("demo", "invalid") }
}
@Test func pathsAndQueryCase() throws {
    let day = try #require(SchoolTime.date("2026-10-14"))
    let term = Term(id: "T1", name: "Term", start: day, end: SchoolTime.plus(30, day))
    let reads: [ReadEndpoint] = [
        .profile, .timetable("S", day), .periods("S"), .courses("S", term), .tasks("S", 1),
        .attendance("S", term, day), .messages(1), .message("X"),
    ]
    let urls = try reads.map { try $0.url() }
    #expect(urls.allSatisfy { $0.absoluteString.hasPrefix("https://aplikace.skolaonline.cz/solapi/api/v1/") })
    #expect(urls[1].query?.contains("DateFrom=2026-10-12T00:00:00") == true)
    #expect(urls[1].query?.contains("DateTo=2026-10-18T23:59:59") == true)
    #expect(urls[1].query?.contains("StudentId=S") == true)
    #expect(urls[3].path.hasSuffix("/students/S/marks/bySubject"))
    #expect(urls[3].query == "SemesterId=T1")
    #expect(urls[4].query?.contains("Pagination.PageNumber=1") == true)
    #expect(urls[5].query?.contains("studentId=S") == true)
    #expect(throws: SchoolError.incomplete) { try ReadEndpoint.message("..").url() }
}

@Test func lockedChecksRequireOptInAndPreserveScopeOnRefresh() async throws {
    let vault = FakeVault()
    let responder = Responder()
    let service = SchoolService(vault: vault, send: { try await responder.serve($0) })
    _ = try await service.signIn("žák", "a&b=c+# %")
    #expect(try await service.lockedProfile(for: "selected") == nil)
    try await service.enableLockedChecks(scope: "selected")
    #expect(try await service.lockedProfile(for: "other") == nil)
    let cold = SchoolService(vault: vault, send: { try await responder.serve($0) })
    #expect(try await cold.lockedProfile(for: "selected")?.students.count == 2)
    _ = try await cold.read(.timetable("c1", Date()))
    #expect(try vault.read()?.access == "fresh")
    #expect(try vault.read()?.roomScope == "selected")
    try await cold.enableLockedChecks(scope: nil)
    #expect(try vault.read()?.roomScope == nil)
    #expect(try await cold.lockedProfile(for: "selected") == nil)
    try await cold.signOut()
    #expect(try vault.read() == nil)
}

@Test func existingTokenHasNoLockedAccess() throws {
    let old = Data(#"{"access":"fake","expires":0}"#.utf8)
    #expect(try JSONDecoder().decode(SchoolToken.self, from: old).roomScope == nil)
}
