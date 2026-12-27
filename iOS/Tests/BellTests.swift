import Foundation
import Testing

@testable import SchoolCore

private let day = SchoolTime.date("2026-10-14")!
private let week = "2026-10-12"
private func at(_ hour: String) -> Date { SchoolTime.date("2026-10-14T" + hour + ":00")! }
private func lesson(
    _ start: Int, _ room: String, subject: String = "Fyzika", cancelled: Bool = false, id: String = "abc",
    date: Date = day
) -> Lesson {
    Lesson(
        id: id, date: date, subject: Subject(id: subject, name: subject, abbr: "F"), from: start,
        to: start + 45, teacher: "Test", room: room, status: cancelled ? .cancelled : .normal, detail: "")
}
private func plan(_ lessons: Lesson...) -> [BellSlot] { BellSlot.plan(Schedule(lessons: lessons)) }

@Test func roomChangeGivesActualLocationOnceDespiteChangedIDs() throws {
    var history = RoomHistory()
    let first = plan(lesson(600, "A 101"))
    #expect(history.record(first, week: week, now: at("07:00")).isEmpty)
    let latest = plan(lesson(600, "B 204", id: "replacement"))
    let alert = try #require(history.record(latest, week: week, now: at("09:55")).first)
    #expect(alert.body.contains("A 101 → B 204"))
    #expect(alert.body.contains("10:00"))
    #expect(alert.body.contains("Fyzika"))
    #expect(history.record(latest, week: week, now: at("10:12")).isEmpty)
    let encoded = try JSONEncoder().encode(history)
    #expect(!String(decoding: encoded, as: UTF8.self).contains("Fyzika"))
    var restored = try JSONDecoder().decode(RoomHistory.self, from: encoded)
    #expect(restored.record(first, week: week, now: at("10:18")).first?.oldRoom == "B 204")
    #expect(restored.record(latest, week: week, now: at("10:45")).isEmpty)
}

@Test func roomFormattingAndMissingDataDoNotCauseSpuriousAlerts() {
    var memory = RoomHistory()
    for room in ["B 204 · A 102", "a102 · B204", "", "B 204 · a102"] {
        #expect(memory.record(plan(lesson(510, room)), week: week, now: day).isEmpty)
    }
    #expect(memory.record(plan(lesson(510, "C 210")), week: week, now: day).count == 1)
    #expect(memory.record(plan(lesson(510, "D 300", cancelled: true)), week: week, now: day).isEmpty)
    #expect(memory.record(plan(lesson(510, "A 101", subject: "Český jazyk")), week: week, now: day).isEmpty)
}

@Test func upcomingWeekPersistsAcrossMondayWithoutNewBaseline() {
    var memory = RoomHistory()
    let monday = SchoolTime.plus(5, day)
    let first = plan(lesson(540, "A 104", date: monday))
    #expect(memory.record(first, week: "2026-10-19", now: day).isEmpty)
    let moved = plan(lesson(540, "B 209", date: monday))
    #expect(memory.record(moved, week: "2026-10-19", now: monday).count == 1)
}

@Test func movesAreScheduledAtBreaksAndLongGapsAreBounded() {
    let slots = plan(
        lesson(720, "C"), lesson(480, "A 102"), lesson(535, "A102"), lesson(590, "B 201"),
        lesson(645, "C", cancelled: true))
    #expect(slots.count == 4)
    #expect(slots.map(\.moving) == [false, false, true, true])
    #expect(slots.map(\.breakStart) == [at("07:50"), at("08:45"), at("09:40"), at("11:50")])
    #expect(BellSlot.next(slots, at: at("09:40"))?.room == "B 201")
    #expect(BellSlot.next(slots, at: at("09:50"))?.room == "C")
    #expect(BellSlot.next(slots, at: at("12:00")) == nil)
}

@Test func noGuessesForParallelClassesOrMissingRooms() {
    let slots = plan(lesson(480, "A"), lesson(480, "B"), lesson(540, "C"), lesson(600, ""), lesson(660, "A"))
    #expect(slots.count == 3)
    #expect(slots.allSatisfy { !$0.moving })
    #expect(BellSlot.next([], at: day) == nil)
    #expect(BellSlot.next(slots, at: SchoolTime.plus(-3, day)) == nil)
}
@Test func dayBoundaryDoesNotImplyRoomChange() {
    let slots = plan(lesson(480, "A"), lesson(480, "B", date: SchoolTime.plus(1, day)))
    #expect(slots.allSatisfy { !$0.moving })
    #expect(BellSlot.next(slots, at: at("18:00"))?.room == "B")
}
@Test func substitutionInTheSameSlotCanChangeRooms() {
    var history = RoomHistory()
    _ = history.record(plan(lesson(540, "A 205")), week: week, now: day)
    let change = plan(lesson(540, "B 303", subject: "Matematika", id: "new"))
    #expect(history.record(change, week: week, now: day).first?.slot.subject == "Matematika")
}
