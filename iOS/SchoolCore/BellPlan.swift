import CryptoKit
import Foundation

struct BellSlot: Equatable, Sendable {
    let lessonKey: String
    let subject: String
    let room: String
    let start: Date
    let end: Date
    let breakStart: Date
    let moving: Bool
    var clock: String { SchoolTime.format(start, "H:mm") }
    var label: String { [subject, room, clock].filter { !$0.isEmpty }.joined(separator: " · ") }
    var week: String { SchoolTime.key(SchoolTime.monday(start)) }

    static func canonical(_ room: String) -> String {
        room.components(separatedBy: "·").map {
            $0.filter { !$0.isWhitespace }.uppercased()
        }.sorted().joined(separator: "·")
    }

    static func plan(_ week: Schedule) -> [BellSlot] {
        let days = Dictionary(grouping: week.lessons.filter { !$0.cancelled && $0.to > $0.from }) {
            SchoolTime.day($0.date)
        }
        var result: [BellSlot] = []
        for date in days.keys.sorted() {
            let groups = Dictionary(grouping: days[date]!, by: \.from)
            var previous: BellSlot?
            for minute in groups.keys.sorted() {
                let rows = groups[minute]!.sorted { $0.subject.id < $1.subject.id }
                let first = rows[0]
                // Do not guess which group the student attends for parallel classes.
                guard
                    rows.allSatisfy({
                        $0.subject.id == first.subject.id && canonical($0.room) == canonical(first.room)
                    })
                else {
                    previous = nil
                    continue
                }
                func at(_ m: Int) -> Date {
                    SchoolTime.calendar.date(bySettingHour: m / 60, minute: m % 60, second: 0, of: date)
                        ?? SchoolTime.plus(1, date)
                }
                let start = at(minute)
                let end = first.to == 1440 ? SchoolTime.plus(1, date) : at(first.to)
                let gap = previous.map { start.timeIntervalSince($0.end) } ?? .infinity
                let show = gap > 0 && gap <= 30 * 60 ? previous!.end : start.addingTimeInterval(-600)
                let before = previous?.room ?? ""
                // Substitutions can replace both the school row ID and the subject.
                let key = SchoolTime.key(date) + "/\(minute)"
                let slot = BellSlot(
                    lessonKey: SHA256.hash(data: Data(key.utf8)).map { String(format: "%02x", $0) }.joined(),
                    subject: first.subject.name, room: first.room, start: start, end: end,
                    breakStart: max(previous?.end ?? date, show),
                    moving: gap >= 0 && !before.isEmpty && !first.room.isEmpty
                        && canonical(before) != canonical(first.room))
                result.append(slot)
                previous = slot
            }
        }
        return result
    }
    static func next(_ slots: [BellSlot], at now: Date) -> BellSlot? {
        slots.first {
            $0.start > now && $0.breakStart < $0.start && $0.start.timeIntervalSince(now) <= 24 * 3600
        }
    }
}

struct RoomMove: Equatable {
    let slot: BellSlot
    let oldRoom: String
    var body: String {
        "\(slot.subject) · \(SchoolTime.format(slot.start, "EEE d. M. H:mm"))\n\(oldRoom) → \(slot.room)"
    }
}

struct RoomHistory: Codable, Equatable {
    private var weeks: [String: [String: String]] = [:]
    // Only call for successfully fetched weeks. A new week is a silent baseline.
    mutating func record(_ slots: [BellSlot], week: String, now: Date) -> [RoomMove] {
        let prior = weeks[week] ?? [:]
        var current: [String: String] = [:]
        var moves: [RoomMove] = []
        for slot in slots where slot.week == week && slot.end > now {
            let old = prior[slot.lessonKey]
            if slot.room.isEmpty {
                current[slot.lessonKey] = old
                continue
            }
            current[slot.lessonKey] = slot.room
            if let old, BellSlot.canonical(old) != BellSlot.canonical(slot.room) {
                moves.append(RoomMove(slot: slot, oldRoom: old))
            }
        }
        weeks[week] = current
        weeks = weeks.filter { $0.key >= SchoolTime.key(SchoolTime.monday(now)) }
        return moves
    }
}
