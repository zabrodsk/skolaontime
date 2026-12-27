import Foundation
import Testing

@testable import SchoolCore

private func example() throws -> Demo {
    let path = URL(fileURLWithPath: #filePath).deletingLastPathComponent().deletingLastPathComponent()
        .deletingLastPathComponent()
        .appendingPathComponent("Shared/Demo.json")
    return try Demo(data: Data(contentsOf: path))
}
private func data(_ raw: String) -> Data { Data(raw.utf8) }

@Test func demoClassesAndTasks() throws {
    let sample = try example()
    #expect(sample.week.lessons.count == 31)
    #expect(sample.week.current(sample.now)?.subject.name == "Fyzika")
    #expect(sample.week.next(sample.now)?.room == "A 308")
    let day = sample.week.on(sample.now)
    #expect(day[4].status == .substitution)
    #expect(day[5].cancelled)
    let later = try #require(SchoolTime.date("2026-10-14T13:20:00"))
    #expect(sample.week.current(later) == nil)
    #expect(sample.week.next(later)?.subject.name == "Informatika")
    #expect(sample.week.exams.first?.title == "Písemka z funkcí")
    #expect(sample.tasks.filter { !$0.closed }.count == 4)
    #expect(sample.messages.count == 2)
    #expect(!sample.messages[0].read)
    #expect(sample.courses.count == 10)
    #expect(sample.attendance.first?.subject.name == "Fyzika")
    #expect(Term.current(sample.terms, at: sample.now).id == "one")
}
@Test func datesUsePragueAndCrossDST() throws {
    let t = try #require(SchoolTime.date("2026-03-29T00:00:00"))
    #expect(SchoolTime.plus(1, t).timeIntervalSince(t) == 23 * 3600)
    #expect(SchoolTime.key(SchoolTime.monday(t)) == "2026-03-23")
    #expect(SchoolTime.key(try #require(SchoolTime.date("2026-10-13T23:12:04Z"))) == "2026-10-14")
    #expect(SchoolTime.minute(try #require(SchoolTime.date("2026-10-14T09:12:04.000+02:00"))) == 552)
    #expect(SchoolTime.key(Term.current([], at: t).start) == "2026-02-01")
    #expect(
        SchoolTime.key(Term.current([], at: try #require(SchoolTime.date("2027-01-01"))).start) == "2026-09-01")
}
@Test func weightedAverageAndTarget() throws {
    let sample = try example()
    let math = try #require(sample.courses.first { $0.subject.abbr == "M" })
    #expect(math.stats.count == 4)
    #expect(math.stats.total == 11)
    #expect(math.stats.average == 2)
    #expect(math.stats.adding(1, weight: 5) == 27.0 / 16)
    #expect(math.stats.required(for: 1.5, weight: 5) == nil)
    #expect(math.stats.required(for: 2, weight: 5) == 2)
    #expect(math.stats.required(for: 2.5, weight: 5) == 3)
    #expect(math.stats.adding(3, weight: 0) == nil)
    #expect(math.label == "2,00")
}
@Test func noGuessingPointsOrText() throws {
    let json =
        #"{"subjects":[{"subject":{"name":"A"},"averageTextType":"marks","averageText":"1,70","marks":[{"markDate":"2026-01-02","markText":"2-","valueToAverage":"2,5","weight":2},{"markDate":"2026-01-02","markText":"N","weight":2},{"markDate":"2026-01-03","markText":"5","weight":0}]},{"subject":{"name":"B"},"averageText":"90 %","averageTextType":"percentages","marks":[{"markDate":"2026-01-01","isPercents":true,"markText":"90","weight":4}]},{"subject":{"name":"C"},"averageTextType":"points","marks":[{"markDate":"2026-01-01","isPoints":true,"markText":"3","maxPoints":8,"weight":1}]}]}"#
    let courses = try SchoolData.courses(data(json))
    #expect(courses[0].average == 1.7)
    #expect(courses[0].stats.average == 2.5)
    #expect(courses[0].estimate)
    #expect(courses[1].stats.average == nil)
    #expect(courses[1].label == "90 %")
    #expect(courses[2].marks.first?.text == "3/8")
    #expect(courses[2].average == nil)
    #expect(throws: SchoolError.incomplete) { try SchoolData.courses(data("{}")) }
}
@Test func absenceLimitAccountsForExtraLessons() throws {
    let sample = try example()
    var physics = try #require(sample.attendance.first)
    #expect(physics.estimate(missing: 0, attending: 0, personal: 30).spare == 0)
    let estimate = physics.estimate(missing: 1, attending: 0, personal: 30)
    #expect(estimate.total == 15 && estimate.missed == 4)
    #expect(estimate.needed == 1)
    #expect(estimate.limit == 25)
    physics.limit = nil
    #expect(physics.estimate(missing: 1, attending: 1, personal: 25).percentage == 25)
    #expect(physics.estimate(missing: 0, attending: 0, personal: 100).spare == nil)
    #expect(physics.estimate(missing: 0, attending: 0, personal: 0).needed == nil)
}
@Test func parentOnlyShowsChildren() throws {
    let raw =
        #"{"userType":"parent","userUID":"p","personID":"notChild","children":[{"id":"c1","displayName":"Student 1"},{"id":"c2","displayName":"Student 2"}]}"#
    let parent = try SchoolData.profile(data(raw))
    #expect(parent.students.map(\.id) == ["c1", "c2"])
    #expect(throws: SchoolError.invalidStudent) {
        try SchoolData.profile(data(#"{"userType":"parent","children":[]}"#))
    }
    #expect(throws: SchoolError.unsupported) { try SchoolData.profile(data(#"{"userType":"employee"}"#)) }
}
@Test func localTasksAndSchoolState() throws {
    let raw =
        #"{"homeworks":[{"id":"1","name":"A","content":"<p>Text &amp; text</p><script>hidden</script>","dateEnd":"2026-01-01","dateEndStudent":"2026-01-05","stateHomeWork":"returned","done":true},{"id":"2","stateHomeWork":"canceled"},{"id":"3","stateHomeWork":"waitingForEvaluation"}]}"#
    let items = try SchoolData.homework(data(raw))
    #expect(items.count == 2)
    #expect(items[0].detail == "Text & text")
    #expect(items[0].due.map(SchoolTime.key) == "2026-01-05")
    #expect(!items[0].closed && items[1].closed)
    var planner = Planner()
    planner.checked.insert(items[0].id)
    #expect(planner.done(items[0]))
    #expect(!items[0].closed)
}
@Test func optionsAndMessagesOmitSecrets() async throws {
    #expect(Hook.validate("http://example.invalid", key: "example", topics: [.grades]) == nil)
    #expect(Hook.validate("https://a:b@example.invalid/", key: "example", topics: [.grades]) == nil)
    #expect(Hook.validate("https://example.invalid/?access=secret", key: "example", topics: [.grades]) == nil)
    #expect(Hook.validate("https://example.invalid/", key: "example", topics: []) == nil)
    let hook = try #require(Hook.validate("https://example.invalid/receive", key: "example", topics: [.grades]))
    let signal = Signal([.grades])
    try await hook.send(signal) { request in
        #expect(request.httpMethod == "POST")
        #expect(request.value(forHTTPHeaderField: "Authorization") == "Bearer example")
        #expect(request.value(forHTTPHeaderField: "Idempotency-Key") == signal.eventId)
        let body = try #require(request.httpBody)
        let keys = try #require(try JSONSerialization.jsonObject(with: body) as? [String: Any])
        #expect(Set(keys.keys) == Set(["event", "eventId", "timestamp", "topics"]))
        return (Data(), 202)
    }
}
@Test func changesRequireStableRangeAndSuccessfulReads() throws {
    let demo = try example()
    var ledger = ChangeLedger()
    let week = Snapshot.timetable(demo.week, now: demo.now)
    ledger.record(
        [.timetable: week, .attendance: .attendance(demo.attendance, term: demo.terms[0])],
        enabled: [.timetable, .attendance])
    #expect(ledger.pending.isEmpty)
    var reverse = demo.week
    reverse.lessons.reverse()
    var attendance = demo.attendance
    attendance[0].total += 1
    ledger.record(
        [
            .timetable: .timetable(reverse, now: demo.now),
            .attendance: .attendance(attendance, term: demo.terms[0]),
        ], enabled: [.timetable, .attendance])
    #expect(ledger.pending.isEmpty)
    ledger.record([:], enabled: [.timetable])
    ledger.record([.timetable: Snapshot(week.range, [["change"]])], enabled: [.timetable])
    ledger.record([.timetable: Snapshot(week.range, [["change"]])], enabled: [.timetable])
    ledger.record([.timetable: Snapshot("new week", [])], enabled: [.timetable])
    #expect(ledger.pending.count == 1)
    #expect(ledger.pending.first?.topics == ["timetable"])
    let encoded = String(decoding: try JSONEncoder().encode(ledger), as: UTF8.self)
    #expect(!encoded.contains("Fyzika"))
}
@Test func nextSchoolDaySkipsCancelledLessonsAndHandlesFriday() throws {
    let demo = try example()
    let scheduled = demo.week.firstAfterToday(demo.now)
    #expect(scheduled?.subject.name == "Zeměpis")
    #expect(scheduled?.from == 480)
    let friday = try #require(SchoolTime.date("2026-10-16T17:30:00"))
    #expect(demo.week.firstAfterToday(friday) == nil)
    let cancellation = try #require(demo.week.lessons.first(where: { $0.cancelled }))
    let one = Schedule(lessons: [cancellation])
    #expect(one.firstAfterToday(SchoolTime.plus(-1, cancellation.date)) == nil)
}
@Test func scopedSignalsIgnoreDeselectedSectionsAndBoundRetries() throws {
    var ledger = ChangeLedger()
    for i in 0...21 {
        ledger.record(
            [.planner: Snapshot("", [[String(i)]]), .homework: Snapshot("", [[String(i)]])], enabled: [.planner]
        )
    }
    #expect(ledger.pending.count == 10)
    #expect(ledger.pending.allSatisfy { $0.topics == ["planner"] })
    #expect(ledger.baseline[.homework] == nil)
    let oldest = ledger.pending.first?.eventId
    let restored = try JSONDecoder().decode(ChangeLedger.self, from: JSONEncoder().encode(ledger))
    #expect(restored.pending.first?.eventId == oldest)
}
