import Foundation

enum SchoolError: Error, LocalizedError, Equatable, Sendable {
    case unavailable, incomplete, forbidden, login, ended, client, unsupported, rate, secureStorage,
        invalidStudent, offline
    var errorDescription: String? {
        switch self {
        case .unavailable: "Škola Online právě neodpovídá. Zkus to znovu za chvíli."
        case .incomplete: "Škola Online vrátila neúplné údaje."
        case .forbidden: "Škola tuto část pro tvůj účet nezpřístupnila."
        case .login: "Přihlášení se nezdařilo. Zkontroluj jméno a heslo do Školy Online."
        case .ended: "Přihlášení vypršelo. Přihlas se prosím znovu."
        case .client: "Škola Online nepovolila přístup z této aplikace."
        case .unsupported: "Použij žákovský nebo rodičovský účet Školy Online."
        case .rate: "Škola Online přijala příliš mnoho požadavků. Zkus to později."
        case .secureStorage: "Přihlášení nejde bezpečně uložit. Odemkni zařízení a zkus to znovu."
        case .invalidStudent: "V tomto účtu není vybraný žák dostupný."
        case .offline: "Připoj se k internetu a zkus to znovu."
        }
    }
}

private typealias Object = [String: Any]
extension Dictionary where Key == String, Value == Any {
    fileprivate func s(_ key: String, _ fallback: String = "") -> String {
        if let text = self[key] as? String {
            let v = text.trimmingCharacters(in: .whitespacesAndNewlines)
            return v.isEmpty ? fallback : v
        }
        if let n = self[key] as? NSNumber { return n.stringValue }
        return fallback
    }
    fileprivate func n(_ key: String) -> Double? { number(s(key)) }
    fileprivate func i(_ key: String) -> Int { Int(s(key)) ?? 0 }
    fileprivate func o(_ key: String) -> Object { self[key] as? Object ?? [:] }
    fileprivate func items(_ key: String) -> [Object] { self[key] as? [Object] ?? [] }
    fileprivate func flag(_ key: String) -> Bool { (self[key] as? Bool) == true }
    fileprivate func date(_ key: String) -> Date? { SchoolTime.date(s(key)) }
    fileprivate func plain(_ key: String) -> String { SchoolData.plain(s(key)) }
    fileprivate func subject(_ alternative: String = "Bez předmětu") -> Subject {
        let name = s("name", s("abbrev", alternative))
        return Subject(id: s("id", name), name: name, abbr: s("abbrev", String(name.prefix(3))))
    }
    fileprivate var teacher: String {
        let name = [s("firstName", s("name")), s("lastName", s("surname"))].filter { !$0.isEmpty }.joined(
            separator: " ")
        return s("displayName", name.isEmpty ? s("abbrev") : name)
    }
}
private func join(_ texts: [String], _ separator: String = " · ") -> String {
    var seen = Set<String>()
    return texts.filter { !$0.isEmpty && seen.insert($0).inserted }.joined(separator: separator)
}

enum SchoolData {
    static func plain(_ raw: String) -> String {
        // This is text-only. Loading an attributed HTML string can fetch external resources.
        var text = raw.replacingOccurrences(
            of: "(?is)<(script|style)\\b[^>]*>.*?</\\1>", with: "", options: .regularExpression
        )
        .replacingOccurrences(of: "(?i)<(?:br\\s*/?|/p|/div|/li)>", with: "\n", options: .regularExpression)
        .replacingOccurrences(of: "(?i)</?[a-z][^>]*>", with: "", options: .regularExpression)
        for (symbol, value) in [
            ("&nbsp;", " "), ("&lt;", "<"), ("&gt;", ">"), ("&quot;", "\""), ("&#39;", "'"), ("&amp;", "&"),
        ] {
            text = text.replacingOccurrences(of: symbol, with: value)
        }
        return text.trimmingCharacters(in: .whitespacesAndNewlines)
    }
    private static func root(_ data: Data) throws -> Object {
        guard let obj = try? JSONSerialization.jsonObject(with: data) as? Object else {
            throw SchoolError.incomplete
        }
        return obj
    }
    private static func collection(_ data: Data, _ key: String) throws -> [Object] {
        guard let items = try root(data)[key] as? [Object] else { throw SchoolError.incomplete }
        return items
    }
    static func profile(_ data: Data) throws -> Profile {
        let raw = try root(data)
        let type = raw.s("userType").lowercased()
        guard ["student", "parent"].contains(type) else { throw SchoolError.unsupported }
        let parent = type == "parent"
        let name = raw.s("fullName", raw.s("firstName"))
        let person = raw.s("personID", raw.s("personId"))
        let students =
            parent
            ? raw.items("children").map {
                Student(
                    id: $0.s("id"),
                    name: $0.s("displayName", join([$0.s("firstName"), $0.s("lastName")], " ")),
                    group: $0.s("className"))
            } : [Student(id: person, name: name, group: raw.o("class").s("name"))]
        guard !students.isEmpty, students.allSatisfy({ !$0.id.isEmpty && !$0.name.isEmpty }) else {
            throw SchoolError.invalidStudent
        }
        return Profile(
            id: raw.s("userUID", person), name: name, school: raw.s("schoolOrganizationName"),
            students: students, parent: parent)
    }
    static func terms(_ data: Data) throws -> [Term] {
        try collection(data, "semester").compactMap {
            guard !$0.s("id").isEmpty, let from = $0.date("dateFrom"), let to = $0.date("dateTo") else {
                return nil
            }
            return Term(
                id: $0.s("id"), name: $0.s("name"), start: SchoolTime.day(from), end: SchoolTime.day(to))
        }.sorted { $0.start < $1.start }
    }
    static func courses(_ data: Data) throws -> [Course] {
        try collection(data, "subjects").map { item in
            let sub = item.o("subject").subject()
            let teachers = item.items("teachers")
            let list = item.items("marks")
            let scale = item.s(
                "averageTextType",
                list.contains { $0.flag("isPercents") || $0.flag("isPoints") } ? "other" : "marks"
            ).lowercased()
            let marks = list.enumerated().compactMap { index, raw -> Mark? in
                guard let date = raw.date("markDate") else { return nil }
                let teacher = teachers.first { $0.s("id") == raw.s("teacherId") }?.teacher ?? ""
                var text = raw.s("markText")
                let points = raw.flag("isPoints")
                let percent = raw.flag("isPercents")
                let source = raw.s("valueToAverage")
                let candidate = source.isEmpty && !points && !percent ? number(text) : number(source)
                let value = scale == "marks" && (1...5).contains(candidate ?? 0) ? candidate : nil
                if text.isEmpty {
                    text = raw.s("calculatedMarkText", "Slovně")
                } else if points && !raw.s("maxPoints").isEmpty && !text.contains("/") {
                    text += "/" + raw.s("maxPoints")
                } else if percent && !text.contains("%") {
                    text += " %"
                }
                return Mark(
                    id: raw.s("id", "\(sub.id)-\(index)"), date: date, edited: raw.date("editDate") ?? date,
                    title: plain(raw.s("theme", raw.s("type", "Hodnocení"))), teacher: teacher,
                    note: join(
                        [raw.plain("verbalEvaluation"), raw.plain("comment"), raw.plain("typeNote")], "\n"),
                    text: text, weight: raw.n("weight"), value: value)
            }.sorted { $0.date > $1.date }
            return Course(subject: sub, marks: marks, official: item.s("averageText"), scale: scale)
        }.sorted { $0.subject.name.localizedStandardCompare($1.subject.name) == .orderedAscending }
    }
    private static func status(_ h: Object) -> Lesson.Status {
        let type = h.o("hourType")
        let kind = h.o("hourKind")
        let text = join([
            type.s("displayName"), type.s("description"), kind.s("name"), kind.s("description"), h.s("title"),
            type.s("id"),
        ])
        .folding(options: [.diacriticInsensitive, .caseInsensitive], locale: SchoolTime.locale)
        if ["odpad", "zrusen", "cancel", "nevyucuje", "bez vyuky"].contains(where: text.contains) {
            return .cancelled
        }
        if ["supl", "substitu", "zastup"].contains(where: text.contains) { return .substitution }
        if ["zmen", "presun", "premist", "change"].contains(where: text.contains) { return .change }
        return .normal
    }
    static func schedule(_ data: Data) throws -> Schedule {
        var schedule = Schedule()
        for d in try collection(data, "days") {
            guard let date = d.date("date") else { continue }
            let raw = d.items("schedules")
            for (i, h) in raw.enumerated() {
                guard let begin = h.date("beginTime"), let end = h.date("endTime") else { continue }
                let from = SchoolTime.minute(begin)
                let to = SchoolTime.minute(end)
                let subject = h.o("subject").subject(
                    plain(h.s("title", h.o("hourKind").s("name", "Školní akce"))))
                let notes = d.items("teachingInformations").filter {
                    !$0.s("lessonId").isEmpty && $0.s("lessonId") == h.s("lessonIdFrom")
                        && ($0.o("subject").isEmpty || $0.o("subject").s("id") == subject.id)
                }.map { $0.plain("information") }
                let detail = join(
                    [
                        h.plain("title") == subject.name ? "" : h.plain("title"), h.plain("description"),
                        h.o("hourType").s("displayName"), h.o("hourType").s("description"),
                    ] + notes, "\n")
                let room = join(h.items("rooms").map { $0.s("abbrev", $0.s("name")) })
                let id = [
                    SchoolTime.key(date), h.s("scheduledHourId", String(i)),
                    h.s("scheduledHourOrder", String(i)),
                ].joined(separator: "/")
                schedule.lessons.append(
                    Lesson(
                        id: id, date: SchoolTime.day(date), subject: subject, from: from,
                        to: to == 0 && from > 0 ? 1440 : to,
                        teacher: join(h.items("teachers").map(\.teacher)),
                        room: room.isEmpty && h.flag("onLineMeeting") ? "Online" : room,
                        status: status(h), detail: detail))
            }
            for (i, e) in d.items("evaluations").enumerated()
            where !e.flag("entred") && e.s("valueToDisplay").isEmpty {
                let lesson = raw.first {
                    (!e.s("scheduledHourId").isEmpty && $0.s("scheduledHourId") == e.s("scheduledHourId"))
                        || (!e.s("lessonId").isEmpty && $0.s("lessonIdFrom") == e.s("lessonId"))
                }
                if let lesson, status(lesson) == .cancelled { continue }
                let subject = (lesson?.o("subject") ?? [:]).subject(e.s("subjectName", "Zkoušení"))
                let id = "exam-" + e.s("evaluationId", SchoolTime.key(date) + "-\(i)")
                let due = lesson?.date("beginTime").map {
                    SchoolTime.calendar.date(
                        byAdding: .minute, value: SchoolTime.minute($0), to: SchoolTime.day(date)) ?? date
                }
                schedule.exams.append(
                    Assignment(
                        id: id, subject: subject, title: plain(e.s("theme", e.o("type").s("name", "Písemka"))),
                        detail: e.plain("comment"), due: due ?? date, kind: .exam))
            }
        }
        return schedule
    }
    static func homework(_ data: Data) throws -> [Assignment] {
        let states = [
            "awaitingElaboration": "Zadáno", "waitingForEvaluation": "Odevzdáno", "fulfilled": "Splněno",
            "notFulfilled": "Nesplněno",
            "evaluated": "Ohodnoceno", "afterTheDeadline": "Po termínu", "returned": "Vráceno",
            "done": "Hotovo",
        ]
        return try collection(data, "homeworks").compactMap { t in
            let state = t.s("stateHomeWork")
            guard state != "canceled", !t.s("id").isEmpty else { return nil }
            let closed =
                state != "returned"
                && (t.flag("done") || t.flag("closed") || t.flag("doneTeacher")
                    || ["fulfilled", "evaluated", "done", "waitingForEvaluation"].contains(state))
            let files = t.items("attachments").map {
                "Příloha ve Škole Online · " + $0.s("nameUser", $0.s("name"))
            }
            return Assignment(
                id: "hw-" + t.s("id"), subject: t.o("subject").subject(),
                title: plain(t.s("name", "Domácí úkol")),
                detail: join([t.plain("content"), t.plain("reasonReturn")] + files, "\n"),
                due: t.date("dateEndStudent") ?? t.date("dateEnd"), kind: .school, closed: closed,
                state: states[state] ?? "")
        }
    }
    static func attendance(_ data: Data) throws -> [Attendance] {
        try collection(data, "subjects").map { a in
            guard let all = Int(a.s("absenceAll")), let total = Int(a.s("numberOfHours")), total >= 0, all >= 0
            else { throw SchoolError.incomplete }
            let limit = a.n("allowedAbsencePercentage").flatMap { (0...100).contains($0) ? $0 : nil }
            return Attendance(
                subject: a.o("subject").subject(), missed: all, total: total, limit: limit,
                excused: a.i("numberOfExcused"), unexcused: a.i("numberOfUnexcused"),
                pending: a.i("numberOfUnevaluated") + a.i("numberOfUnevaluatedWithApology"),
                ignored: a.i("numberOfNotCounted"),
                reported: a.n("absenceAllPercentage"))
        }.sorted { ($0.percentage ?? -1) > ($1.percentage ?? -1) }
    }
    static func messages(_ data: Data) throws -> [Letter] {
        try collection(data, "messages").map { m in
            Letter(
                id: m.s("id"), title: plain(m.s("title", "Bez předmětu")), body: m.plain("text"),
                sender: m.o("sender").s("name", "Škola"),
                date: m.date("sentDate"), read: m.flag("read"),
                attachments: m.items("attachments").map { $0.s("nameUser", $0.s("name")) })
        }
    }
    static func messageText(_ data: Data) throws -> String { try root(data).plain("text") }
}
