import SwiftUI

#if !targetEnvironment(macCatalyst)
    import ActivityKit
    struct NextClass: ActivityAttributes {
        typealias ContentState = ClassDisplay
        var key: String
    }
#endif

struct ClassDisplay: Codable, Hashable, Sendable {
    let subject: String
    let room: String
    let start: Date
    let from: Date
    let clock: String
    var location: String { room.isEmpty ? "Učebna neuvedena" : room }
}

struct ClassTimer: View {
    let lesson: ClassDisplay
    let stale: Bool
    var body: some View {
        Group {
            if stale {
                Text(lesson.clock)
            } else {
                Text(timerInterval: lesson.from...lesson.start, countsDown: true, showsHours: false)
                    .multilineTextAlignment(.trailing)
            }
        }.monospacedDigit().lineLimit(1).minimumScaleFactor(0.7)
    }
}

struct NextClassCard: View {
    let lesson: ClassDisplay
    let stale: Bool
    var body: some View {
        HStack(spacing: 12) {
            VStack(alignment: .leading, spacing: 4) {
                Text(lesson.subject).font(.subheadline.weight(.medium)).foregroundStyle(.secondary).lineLimit(1)
                Text(lesson.location).font(.title.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.56)
            }.frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 4) {
                Text(stale ? "Začátek" : "Začíná v " + lesson.clock).font(.caption).foregroundStyle(.secondary)
                ClassTimer(lesson: lesson, stale: stale)
                    .font(.title2.weight(.semibold)).frame(width: 92, alignment: .trailing)
                    .foregroundStyle(stale ? Color.secondary : Color.accentColor)
            }.fixedSize(horizontal: true, vertical: false)
        }.padding(.horizontal, 20).padding(.vertical, 16)
            .dynamicTypeSize(...DynamicTypeSize.xxLarge)
    }
}
