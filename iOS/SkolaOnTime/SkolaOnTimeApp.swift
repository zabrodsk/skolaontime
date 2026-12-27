import SwiftUI
import UserNotifications

@main
struct SkolaOnTimeApp: App {
    private let store = SchoolStore()
    init() { UNUserNotificationCenter.current().delegate = NotificationPresenter.shared }
    var body: some Scene {
        WindowGroup {
            Root().environment(store)
                .environment(\.locale, SchoolTime.locale)
                .environment(\.timeZone, SchoolTime.zone)
                .environment(\.calendar, SchoolTime.calendar)
                .tint(Palette.brand)
        }.backgroundTask(.appRefresh(RefreshPlan.identifier)) { [store] in
            await store.backgroundSync()
        }
    }
}
