import Foundation
import Security

/// The app never submits a homework, signs a grade, or marks a message as read.
enum ReadEndpoint: Sendable {
    case profile
    case periods(String)
    case courses(String, Term)
    case timetable(String, Date)
    case tasks(String, Int)
    case attendance(String, Term, Date)
    case messages(Int)
    case message(String)

    static let base = "https://aplikace.skolaonline.cz/solapi"
    static func encoded(_ value: String) -> String {
        value.addingPercentEncoding(
            withAllowedCharacters: CharacterSet(
                charactersIn: "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-._~")) ?? ""
    }
    func url() throws -> URL {
        var path = ""
        var query: [String: String] = [:]
        func page(_ n: Int) -> [String: String] {
            ["Pagination.PageNumber": String(n), "Pagination.PageSize": "50"]
        }
        func range(_ start: Date, _ end: Date) -> [String: String] {
            ["DateFrom": SchoolTime.key(start) + "T00:00:00", "DateTo": SchoolTime.key(end) + "T23:59:59"]
        }
        switch self {
        case .profile: path = "user"
        case .periods(let id):
            path = "marks/codeLists"
            query = ["studentId": id]
        case .courses(let id, let term):
            path = "students/" + Self.encoded(id) + "/marks/bySubject"
            query = term.id.isEmpty ? range(term.start, term.end) : ["SemesterId": term.id]
        case .timetable(let id, let day):
            let start = SchoolTime.monday(day)
            path = "timeTable"
            query = range(start, SchoolTime.plus(6, start))
            query["StudentId"] = id
        case .attendance(let id, let term, let day):
            path = "absences/inSubject"
            query = range(term.start, min(term.end, max(term.start, day)))
            query["studentId"] = id
        case .tasks(let id, let n):
            path = "students/" + Self.encoded(id) + "/homeworks"
            query = page(n)
            query["Filter"] = "all"
        case .messages(let n):
            path = "messages/received"
            query = page(n)
        case .message(let id): path = "messages/received/" + Self.encoded(id)
        }
        guard !path.split(separator: "/").contains(where: { $0 == ".." || $0 == "." }),
            var c = URLComponents(string: Self.base + "/api/v1/" + path)
        else { throw SchoolError.incomplete }
        if !query.isEmpty {
            c.queryItems = query.sorted { $0.key < $1.key }.map { URLQueryItem(name: $0.key, value: $0.value) }
        }
        guard let url = c.url else { throw SchoolError.incomplete }
        return url
    }
}

struct Keychain: Sendable {
    private let service: String
    init(_ service: String) { self.service = service }
    private var query: [CFString: Any] {
        [
            kSecClass: kSecClassGenericPassword, kSecAttrService: service, kSecAttrAccount: "active",
            kSecUseDataProtectionKeychain: true,
        ]
    }
    func value() throws -> Data? {
        var q = query
        q[kSecReturnData] = true
        q[kSecMatchLimit] = kSecMatchLimitOne
        var item: CFTypeRef?
        let code = SecItemCopyMatching(q as CFDictionary, &item)
        if code == errSecItemNotFound { return nil }
        guard code == errSecSuccess, let data = item as? Data else { throw SchoolError.secureStorage }
        return data
    }
    func save(_ data: Data, afterUnlock: Bool = false) throws {
        let attributes: [CFString: Any] = [
            kSecValueData: data,
            kSecAttrAccessible: afterUnlock
                ? kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
                : kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
        ]
        let code = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if code == errSecItemNotFound {
            let item = query.merging(attributes) { _, v in v }
            guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else {
                throw SchoolError.secureStorage
            }
        } else if code != errSecSuccess {
            throw SchoolError.secureStorage
        }
    }
    func remove() throws {
        let status = SecItemDelete(query as CFDictionary)
        guard status == errSecSuccess || status == errSecItemNotFound else { throw SchoolError.secureStorage }
    }
}
final class NoRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(
        _ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
        newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void
    ) {
        completionHandler(nil)
    }
}
enum Transport {
    static let session: URLSession = {
        let settings = URLSessionConfiguration.ephemeral
        settings.httpCookieStorage = nil
        settings.urlCache = nil
        settings.urlCredentialStorage = nil
        settings.timeoutIntervalForRequest = 20
        settings.timeoutIntervalForResource = 35
        return URLSession(configuration: settings, delegate: NoRedirect(), delegateQueue: nil)
    }()
    static func send(_ request: URLRequest) async throws -> (Data, Int) {
        do {
            let (body, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse else { throw SchoolError.unavailable }
            return (body, http.statusCode)
        } catch let error as URLError
            where [.notConnectedToInternet, .networkConnectionLost, .dataNotAllowed].contains(error.code)
        {
            throw SchoolError.offline
        } catch { throw SchoolError.unavailable }
    }
}
struct SchoolToken: Sendable, Codable {
    var access: String
    var refresh: String?
    var expires: Date
    var roomScope: String?
    static func decode(_ data: Data, previous: String? = nil) throws -> SchoolToken {
        struct Response: Decodable {
            let access_token: String
            let refresh_token: String?
            let expires_in: TimeInterval?
        }
        guard let decoded = try? JSONDecoder().decode(Response.self, from: data),
            !decoded.access_token.isEmpty
        else { throw SchoolError.incomplete }
        return SchoolToken(
            access: decoded.access_token, refresh: decoded.refresh_token ?? previous,
            expires: Date().addingTimeInterval(decoded.expires_in ?? 1800))
    }
}
protocol TokenVault: Sendable {
    func read() throws -> SchoolToken?
    func store(_ token: SchoolToken?) throws
}
struct DeviceVault: TokenVault {
    let key = Keychain("cz.skolaontime.ios.school.v1")
    func read() throws -> SchoolToken? {
        guard let raw = try key.value() else { return nil }
        return try JSONDecoder().decode(SchoolToken.self, from: raw)
    }
    func store(_ token: SchoolToken?) throws {
        if let token {
            try key.save(JSONEncoder().encode(token), afterUnlock: token.roomScope != nil)
        } else {
            try key.remove()
        }
    }
}
actor SchoolService {
    typealias Send = @Sendable (URLRequest) async throws -> (Data, Int)
    private var token: SchoolToken?
    private var renewing: Task<SchoolToken, Error>?
    private let vault: any TokenVault
    private let send: Send
    private var epoch = UUID()
    private var allowed: Set<String> = []
    init(vault: any TokenVault = DeviceVault(), send: @escaping Send = Transport.send) {
        self.vault = vault
        self.send = send
    }
    static func grant(_ values: [String: String], send: Send) async throws -> SchoolToken {
        var request = URLRequest(url: URL(string: ReadEndpoint.base + "/api/connect/token")!)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
        let form = values.merging(["client_id": "test_client"]) { _, v in v }
        request.httpBody = Data(
            form.sorted { $0.key < $1.key }.map {
                ReadEndpoint.encoded($0.key) + "=" + ReadEndpoint.encoded($0.value)
            }.joined(separator: "&").utf8)
        let (body, status) = try await send(request)
        if status == 429 { throw SchoolError.rate }
        if status >= 500 { throw SchoolError.unavailable }
        if status != 200 {
            let error = try? JSONSerialization.jsonObject(with: body) as? [String: Any]
            if ["invalid_client", "unauthorized_client", "invalid_scope"].contains(
                error?["error"] as? String ?? "")
            {
                throw SchoolError.client
            }
            throw values["refresh_token"] == nil ? SchoolError.login : SchoolError.ended
        }
        return try SchoolToken.decode(body, previous: values["refresh_token"])
    }
    func signIn(_ name: String, _ password: String) async throws -> Profile {
        try signOut()
        let id = epoch
        let result = try await Self.grant(
            [
                "username": name, "password": password, "grant_type": "password",
                "scope": "openid offline_access profile sol_api",
            ], send: send)
        guard id == epoch else { throw CancellationError() }
        token = result
        do {
            let info = try await profile()
            guard id == epoch else { throw CancellationError() }
            try vault.store(token)
            return info
        } catch {
            if id == epoch {
                token = nil
                allowed.removeAll()
            }
            throw error
        }
    }
    func restore() async throws -> Profile? {
        guard let stored = try vault.read() else { return nil }
        token = stored
        return try await profile()
    }
    func enableLockedChecks(scope: String?) throws {
        guard var updated = token else { throw SchoolError.ended }
        guard updated.roomScope != scope else { return }
        updated.roomScope = scope
        try vault.store(updated)
        token = updated
    }
    func lockedScope() -> String? { token?.roomScope }
    func lockedProfile(for scope: String) async throws -> Profile? {
        guard let stored = try vault.read(), stored.roomScope == scope else { return nil }
        if token == nil { token = stored }
        guard token?.roomScope == scope else { return nil }
        return try await profile()
    }
    func signOut() throws {
        epoch = UUID()
        renewing?.cancel()
        renewing = nil
        token = nil
        allowed.removeAll()
        try vault.store(nil)
    }
    private func profile() async throws -> Profile {
        let p = try SchoolData.profile(await read(.profile))
        allowed = Set(p.students.map(\.id))
        return p
    }
    private func current(rejected: String? = nil) async throws -> SchoolToken {
        guard let token else { throw SchoolError.ended }
        if token.access != rejected && token.expires.timeIntervalSinceNow > 60 { return token }
        if let renewing { return try await renewing.value }
        guard let key = token.refresh, !key.isEmpty else { throw SchoolError.ended }
        let generation = epoch
        let sender = send
        let job = Task {
            var fresh = try await Self.grant(
                ["grant_type": "refresh_token", "refresh_token": key], send: sender)
            guard epoch == generation else { throw CancellationError() }
            fresh.roomScope = self.token?.roomScope
            try vault.store(fresh)
            self.token = fresh
            return fresh
        }
        renewing = job
        defer { if epoch == generation { renewing = nil } }
        return try await job.value
    }
    func read(_ endpoint: ReadEndpoint) async throws -> Data {
        switch endpoint {
        case .periods(let id), .courses(let id, _), .tasks(let id, _), .attendance(let id, _, _),
            .timetable(let id, _):
            guard allowed.contains(id) else { throw SchoolError.invalidStudent }
        case .messages, .message: guard !allowed.isEmpty else { throw SchoolError.invalidStudent }
        case .profile: break
        }
        let generation = epoch
        var rejected: String?
        for attempt in 0...1 {
            let selected = try await current(rejected: rejected)
            guard epoch == generation else { throw CancellationError() }
            var req = URLRequest(url: try endpoint.url())
            req.setValue("Bearer " + selected.access, forHTTPHeaderField: "Authorization")
            req.setValue("application/json", forHTTPHeaderField: "Accept")
            req.setValue("cs", forHTTPHeaderField: "app-lang")
            let (data, status) = try await send(req)
            guard epoch == generation else { throw CancellationError() }
            switch status {
            case 200...299: return data
            case 401 where attempt == 0: rejected = selected.access
            case 401: throw SchoolError.ended
            case 403: throw SchoolError.forbidden
            case 429: throw SchoolError.rate
            default: throw SchoolError.unavailable
            }
        }
        throw SchoolError.ended
    }
}
