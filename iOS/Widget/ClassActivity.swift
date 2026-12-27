import ActivityKit
import SwiftUI
import WidgetKit

@main
struct ClassActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: NextClass.self) { context in
            NextClassCard(lesson: context.state, stale: context.isStale)
                .activitySystemActionForegroundColor(.blue)
        } dynamicIsland: { context in
            let lesson = context.state
            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: "door.left.hand.open").foregroundStyle(.blue)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text(lesson.clock).monospacedDigit().foregroundStyle(.secondary)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    NextClassCard(lesson: lesson, stale: context.isStale)
                }
            } compactLeading: {
                Text(lesson.room.isEmpty ? String(lesson.subject.prefix(4)) : lesson.room)
                    .font(.subheadline.bold()).lineLimit(1).minimumScaleFactor(0.65)
            } compactTrailing: {
                ClassTimer(lesson: lesson, stale: context.isStale)
                    .font(.subheadline.weight(.medium)).foregroundStyle(.cyan).frame(width: 47)
            } minimal: {
                Text(
                    lesson.room.isEmpty
                        ? String(lesson.subject.prefix(2)) : lesson.room.filter { !$0.isWhitespace }
                )
                .font(.caption.bold()).lineLimit(1).minimumScaleFactor(0.55)
            }
            .keylineTint(.blue)
        }
    }
}
