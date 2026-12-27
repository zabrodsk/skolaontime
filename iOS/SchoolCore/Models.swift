import Foundation

/// Calendar math stays in Prague, including when a student is travelling.
enum SchoolTime {
    static let zone = TimeZone(identifier: "Europe/Prague")!
    static let locale = Locale(identifier: "cs_CZ")
    static var calendar: Calendar {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = zone
        c.firstWeekday = 2
        return c
    }
    static func date(_ text: String) -> Date? {
        guard text.count >= 10 else { return nil }
        if text.hasSuffix("Z") || text.dropFirst(10).contains("+") || text.dropFirst(10).contains("-") {
            let f = ISO8601DateFormatter()
            if let d = f.date(from: text) { return d }
            f.formatOptions.insert(.withFractionalSeconds)
            if let d = f.date(from: text) { return d }
        }
        let components = text.prefix(19).split { !$0.isNumber }.compactMap { Int($0) }
        guard components.count >= 3 else { return nil }
        let c = components + [0, 0, 0]
        return calendar.date(
            from: DateComponents(year: c[0], month: c[1], day: c[2], hour: c[3], minute: c[4], second: c[5]))
    }
    static func key(_ date: Date) -> String {
        let c = calendar.dateComponents([.year, .month, .day], from: date)
        return String(format: "%04d-%02d-%02d", c.year!, c.month!, c.day!)
    }
    static func format(_ date: Date, _ template: String) -> String {
        let f = DateFormatter()
        f.locale = locale
        f.calendar = calendar
        f.timeZone = zone
        f.dateFormat = template
        return f.string(from: date)
    }
    static func label(_ date: Date, relativeTo now: Date) -> String {
        switch calendar.dateComponents([.day], from: day(now), to: day(date)).day {
        case 0: "Dnes"
        case 1: "Zítra"
        case -1: "Včera"
        default: format(date, "d. M.")
        }
    }
    static func day(_ date: Date) -> Date { calendar.startOfDay(for: date) }
    static func plus(_ n: Int, _ date: Date) -> Date { calendar.date(byAdding: .day, value: n, to: date)! }
    static func monday(_ date: Date) -> Date {
        plus(-((calendar.component(.weekday, from: date) + 5) % 7), day(date))
    }
    static func minute(_ date: Date) -> Int {
        calendar.component(.hour, from: date) * 60 + calendar.component(.minute, from: date)
    }
    static func clock(_ n: Int) -> String { String(format: "%d:%02d", n / 60, n % 60) }
    static func same(_ a: Date, _ b: Date) -> Bool { calendar.isDate(a, inSameDayAs: b) }
}
func decimal(_ value: Double, _ places: Int = 2, pad: Bool = false) -> String {
    value.formatted(.number.locale(SchoolTime.locale).precision(.fractionLength((pad ? places : 0)...places)))
}
func number(_ raw: String) -> Double? {
    guard
        let n = Double(
            raw.trimmingCharacters(in: .whitespacesAndNewlines).replacingOccurrences(of: ",", with: ".")),
        n.isFinite
    else { return nil }
    return n
}
struct Student: Identifiable, Hashable, Codable, Sendable {
    let id: String
    var name: String
    var group: String
}
struct Profile: Sendable {
    var id: String
    var name: String
    var school: String
    var students: [Student]
    var parent: Bool
}
struct Term: Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let start: Date
    let end: Date
    static func current(_ dates: [Term], at date: Date) -> Term {
        let day = SchoolTime.day(date)
        let active = dates.filter { $0.start <= day && day <= $0.end }
        if let term = active.first(where: { $0.name.localizedCaseInsensitiveContains("pololet") })
            ?? active.first
        {
            return term
        }
        let c = SchoolTime.calendar.dateComponents([.year, .month], from: date)
        let year = c.year!
        let month = c.month!
        let start = month >= 9 ? year : year - 1
        let first = month >= 9 || month == 1
        return Term(
            id: "", name: first ? "1. pololetí" : "2. pololetí",
            start: SchoolTime.date(first ? "\(start)-09-01" : "\(start+1)-02-01")!,
            end: SchoolTime.date(first ? "\(start+1)-01-31" : "\(start+1)-08-31")!)
    }
}
struct Subject: Hashable, Identifiable, Codable, Sendable {
    let id: String
    let name: String
    let abbr: String
    static let personal = Subject(id: "personal", name: "Osobní", abbr: "Já")
}
struct Lesson: Identifiable, Sendable {
    enum Status: String, Sendable {
        case normal = ""
        case cancelled = "Odpadá"
        case substitution = "Suplování"
        case change = "Změna"
    }
    let id: String
    let date: Date
    let subject: Subject
    let from: Int
    let to: Int
    let teacher: String
    let room: String
    let status: Status
    let detail: String
    var time: String { SchoolTime.clock(from) + " – " + SchoolTime.clock(to) }
    var cancelled: Bool { status == .cancelled }
    func isCurrent(_ now: Date) -> Bool {
        let minute = SchoolTime.minute(now)
        return !cancelled && SchoolTime.same(date, now) && from <= minute && minute < to
    }
}
struct Schedule: Sendable {
    var lessons: [Lesson] = []
    var exams: [Assignment] = []
    func on(_ day: Date) -> [Lesson] {
        lessons.filter { SchoolTime.same($0.date, day) }.sorted { $0.from < $1.from }
    }
    func current(_ now: Date) -> Lesson? { on(now).first { $0.isCurrent(now) } }
    func next(_ now: Date) -> Lesson? { on(now).first { !$0.cancelled && $0.from > SchoolTime.minute(now) } }
    func firstAfterToday(_ now: Date) -> Lesson? {
        let tomorrow = SchoolTime.plus(1, SchoolTime.day(now))
        return lessons.filter { !$0.cancelled && $0.date >= tomorrow }.min {
            $0.date == $1.date ? $0.from < $1.from : $0.date < $1.date
        }
    }
}
struct Mark: Identifiable, Sendable {
    let id: String
    let date: Date
    let edited: Date
    let title: String
    let teacher: String
    let note: String
    let text: String
    let weight: Double?
    let value: Double?
    var numeric: Bool {
        guard let value, let weight else { return false }
        return (1...5).contains(value) && weight.isFinite && weight > 0
    }
}
struct Course: Identifiable, Sendable {
    let subject: Subject
    let marks: [Mark]
    var official: String
    var scale: String
    var id: String { subject.id }
    var stats: GradeMath { GradeMath(marks: scale == "marks" ? marks : []) }
    var average: Double? {
        guard scale == "marks" else { return nil }
        if official.isEmpty { return stats.average }
        if let n = number(official), (1...5).contains(n) { return n }
        return nil
    }
    var label: String { average.map { decimal($0, 2, pad: true) } ?? (official.isEmpty ? "–" : official) }
    var estimate: Bool {
        let missing = marks.contains { !$0.numeric && $0.weight != 0 }
        guard let school = number(official), let calc = stats.average else { return missing }
        return missing || abs(school - calc) > 0.005001
    }
}
struct GradeMath: Sendable {
    private(set) var sum = 0.0
    private(set) var total = 0.0
    private(set) var count = 0
    init(marks: [Mark]) {
        for mark in marks where mark.numeric {
            if let value = mark.value, let weight = mark.weight {
                total += weight
                sum += value * weight
                count += 1
            }
        }
    }
    var average: Double? { total > 0 ? sum / total : nil }
    func adding(_ grade: Double, weight: Double) -> Double? {
        guard (1...5).contains(grade), weight > 0, weight.isFinite else { return nil }
        return (sum + grade * weight) / (total + weight)
    }
    func required(for target: Double, weight: Double) -> Int? {
        guard weight.isFinite && weight > 0 && (1...5).contains(target) else { return nil }
        return (1...5).reversed().first { (adding(Double($0), weight: weight) ?? 6) <= target + 1e-10 }
    }
}
struct Attendance: Identifiable, Sendable {
    let subject: Subject
    var missed: Int
    var total: Int
    var limit: Double?
    var excused: Int
    var unexcused: Int
    var pending: Int
    var ignored: Int
    var reported: Double? = nil
    var id: String { subject.id }
    var percentage: Double? { total > 0 ? reported ?? 100 * Double(missed) / Double(total) : nil }
    func estimate(missing: Int, attending: Int, personal: Double) -> Projection {
        Projection(total: total + missing + attending, missed: missed + missing, limit: limit ?? personal)
    }
    struct Projection {
        var total: Int
        var missed: Int
        var limit: Double
        var percentage: Double? { total > 0 ? 100 * Double(missed) / Double(total) : nil }
        // Both the numerator and denominator increase when missing a future lesson.
        var spare: Int? {
            guard limit >= 0, limit < 100 else { return nil }
            let x = (limit * Double(total) - 100 * Double(missed)) / (100 - limit)
            return Int(exactly: floor(x + 1e-9))
        }
        var needed: Int? {
            guard limit > 0 else { return missed == 0 ? 0 : nil }
            return Int(exactly: max(0, ceil(100 * Double(missed) / limit - Double(total) - 1e-9)))
        }
    }
}
struct Assignment: Identifiable, Codable, Sendable {
    enum Kind: String, Codable, Sendable { case school, personal, exam }
    let id: String
    var subject: Subject
    var title: String
    var detail: String
    var due: Date?
    var kind: Kind
    var closed: Bool = false
    var state: String = ""
    var hasTime: Bool { due.map { SchoolTime.minute($0) != 0 } ?? false }
    func overdue(_ now: Date) -> Bool {
        guard let due else { return false }
        return due < (hasTime ? now : SchoolTime.day(now))
    }
    var order: Date {
        guard let due else { return .distantFuture }
        return hasTime ? due : SchoolTime.plus(1, SchoolTime.day(due)).addingTimeInterval(-1)
    }
}
struct Letter: Identifiable, Sendable {
    let id: String
    let title: String
    var body: String
    let sender: String
    let date: Date?
    var read: Bool
    let attachments: [String]
}
struct Planner: Codable, Sendable {
    var entries: [Assignment] = []
    var checked: Set<String> = []
    var personalLimit: Double = 25
    func done(_ item: Assignment) -> Bool { item.closed || checked.contains(item.id) }
}
