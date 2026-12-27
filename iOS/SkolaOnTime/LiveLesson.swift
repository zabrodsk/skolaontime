import SwiftUI

#if !targetEnvironment(macCatalyst)
    import ActivityKit
#endif

@MainActor
enum LiveLesson {
    static var supported: Bool {
        #if targetEnvironment(macCatalyst)
            false
        #else
            ActivityAuthorizationInfo().areActivitiesEnabled
        #endif
    }

    static func endAll() async {
        #if !targetEnvironment(macCatalyst)
            for live in Activity<NextClass>.activities {
                await live.end(nil, dismissalPolicy: .immediate)
            }
        #endif
    }

    // Only one lesson is pinned. iOS can start a scheduled activity while the app sleeps.
    // The returned key lets us avoid a second sound at the same break.
    static func reconcile(_ slot: BellSlot?, now: Date, foreground: Bool) async throws -> String? {
        #if !targetEnvironment(macCatalyst)
            guard let slot, supported else {
                await endAll()
                return nil
            }
            let state = ClassDisplay(
                subject: String(slot.subject.prefix(100)), room: String(slot.room.prefix(60)),
                start: slot.start, from: slot.breakStart, clock: slot.clock)
            let content = ActivityContent(state: state, staleDate: slot.start)
            for live in Activity<NextClass>.activities {
                if live.content.state.start == slot.start {
                    if #available(iOS 26, *), live.activityState == .pending {
                        if live.content.state == state { return slot.lessonKey }
                        // Reschedule changed alert text and fire time when in foreground.
                        if !foreground && live.content.state.from == state.from {
                            await live.update(content)
                            return slot.lessonKey
                        }
                    } else if live.activityState == .active && slot.breakStart <= now {
                        if live.content.state != state { await live.update(content) }
                        return slot.lessonKey
                    }
                }
                // A background refresh can update an existing activity, even though
                // only the foreground app can request the next scheduled start.
                if !foreground, live.activityState == .active || live.activityState == .stale,
                    slot.breakStart <= now, now < slot.start
                {
                    await live.update(content)
                    return slot.lessonKey
                }
                await live.end(nil, dismissalPolicy: .immediate)
            }
            guard foreground, UIApplication.shared.applicationState == .active else { return nil }
            let attributes = NextClass(key: slot.lessonKey)
            if slot.breakStart <= now {
                _ = try Activity<NextClass>.request(attributes: attributes, content: content)
            } else if #available(iOS 26, *) {
                let alert = AlertConfiguration(
                    title: "Další hodina", body: "\(slot.subject) v \(slot.clock)", sound: .default)
                _ = try Activity<NextClass>.request(
                    attributes: attributes, content: content, style: .standard, alertConfiguration: alert,
                    start: slot.breakStart)
            } else {
                return nil
            }
            return slot.lessonKey
        #else
            return nil
        #endif
    }
}
