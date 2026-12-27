import CryptoKit
import Foundation

enum Topic: String, Codable, Hashable, CaseIterable, Sendable {
    case grades, timetable, homework, attendance, planner
    var name: String {
        switch self {
        case .grades: "Známky"
        case .timetable: "Rozvrh a testy"
        case .homework: "Úkoly ze školy"
        case .attendance: "Absence"
        case .planner: "Moje úkoly a odškrtnutí"
        }
    }
}
struct Signal: Codable, Sendable {
    let event: String
    let eventId: String
    let timestamp: String
    let topics: [String]
    init(_ topics: Set<Topic>, test: Bool = false) {
        self.event = test ? "school.test" : "school.changed"
        self.eventId = UUID().uuidString
        self.timestamp = Date().ISO8601Format()
        self.topics = topics.map(\.rawValue).sorted()
    }
}
struct Hook: Codable, Sendable {
    let url: URL
    let key: String
    let topics: Set<Topic>
    static func validate(_ raw: String, key: String, topics: Set<Topic>) -> Hook? {
        let endpoint = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let token = key.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !topics.isEmpty, !token.isEmpty, !token.contains(where: { $0.isWhitespace }),
            let url = URL(string: endpoint), url.scheme?.lowercased() == "https", let host = url.host,
            !host.isEmpty,
            url.user == nil, url.password == nil, url.fragment == nil, url.query == nil
        else { return nil }
        return Hook(url: url, key: token, topics: topics)
    }
    func send(_ signal: Signal, transport: SchoolService.Send = Transport.send) async throws {
        var request = URLRequest(url: url)
        request.httpMethod = "POST"
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
        request.setValue(signal.eventId, forHTTPHeaderField: "Idempotency-Key")
        request.httpBody = try JSONEncoder().encode(signal)
        let (_, status) = try await transport(request)
        guard (200..<300).contains(status) else { throw SchoolError.unavailable }
    }
}
struct Snapshot: Codable, Sendable, Equatable {
    let range: String
    let signature: Data
    init(_ range: String, _ values: [[String]]) {
        self.range = range
        let rows = values.map { (try? JSONEncoder().encode($0).base64EncodedString()) ?? "" }.sorted()
        signature = Data(SHA256.hash(data: Data(rows.joined(separator: "\n").utf8)))
    }
    static func grades(_ courses: [Course], term: Term) -> Snapshot {
        var values: [[String]] = []
        for c in courses {
            for m in c.marks {
                values.append([
                    c.id, m.id, m.title, m.text, m.weight.map { String($0) } ?? "", m.note,
                    m.date.ISO8601Format(), m.edited.ISO8601Format(),
                ])
            }
        }
        return Snapshot(SchoolTime.key(term.start), values)
    }
    static func timetable(_ week: Schedule, now: Date) -> Snapshot {
        let values = week.lessons.map { l in
            [
                l.id, SchoolTime.key(l.date), String(l.from), String(l.to), l.subject.name, l.teacher, l.room,
                l.status.rawValue, l.detail,
            ]
        }
        return Snapshot(SchoolTime.key(SchoolTime.monday(now)), values + taskValues(week.exams))
    }
    static func taskValues(_ entries: [Assignment]) -> [[String]] {
        entries.map { e in
            [e.id, e.title, e.subject.name, e.detail, e.state, String(e.closed), e.due?.ISO8601Format() ?? ""]
        }
    }
    static func attendance(_ rows: [Attendance], term: Term) -> Snapshot {
        // Number of lessons taught rises normally. Only changed absences should ring.
        let absences = rows.filter { $0.missed > 0 || $0.pending > 0 || $0.ignored > 0 }
        return Snapshot(
            SchoolTime.key(term.start),
            absences.map {
                [
                    $0.id, String($0.missed), String($0.excused), String($0.unexcused), String($0.pending),
                    String($0.ignored),
                ]
            })
    }
}
struct ChangeLedger: Codable, Sendable {
    var baseline: [Topic: Snapshot] = [:]
    var pending: [Signal] = []
    var lastSuccess: Date?
    mutating func record(_ current: [Topic: Snapshot], enabled: Set<Topic>) {
        var changed = Set<Topic>()
        for (topic, snapshot) in current where enabled.contains(topic) {
            if let previous = baseline[topic], previous.range == snapshot.range, previous != snapshot {
                changed.insert(topic)
            }
            baseline[topic] = snapshot
        }
        // Cap the queue during long outages. Keep the oldest delivery ID for retries.
        if !changed.isEmpty {
            if pending.count >= 10 {
                pending.removeLast().topics.compactMap(Topic.init(rawValue:)).forEach { changed.insert($0) }
            }
            pending.append(Signal(changed))
        }
    }
}
