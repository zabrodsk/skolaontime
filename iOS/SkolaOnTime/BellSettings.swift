import SwiftUI
import UserNotifications

struct BellSettings: View {
    @Environment(SchoolStore.self) private var store
    private func option(_ title: String, _ option: BellOption) -> some View {
        Toggle(
            title,
            isOn: Binding(
                get: { store.bell.on(option) },
                set: { desired in
                    let scope = store.scope
                    Task { await store.configureBell(option, desired, for: scope) }
                }))
    }
    var body: some View {
        let bell = store.bell
        Form {
            Section {
                option("Změna učebny v rozvrhu", .reassigned)
                if bell.on(.reassigned) {
                    Toggle(
                        "Kontrolovat i při zamčení",
                        isOn: Binding(
                            get: { bell.whileLocked },
                            set: { desired in
                                let scope = store.scope
                                Task { await store.allowLockedChecks(desired, for: scope) }
                            }))
                }
            } footer: {
                Text(
                    bell.on(.reassigned)
                        ? "Po zapnutí může aplikace po prvním odemčení použít školní přihlášení i při zamčeném telefonu. Čas kontrol určuje iOS."
                        : "Když škola změní místnost, uvidíš při další kontrole předmět, čas a přesun, třeba B 204 → A 308."
                )
            }
            Section {
                option("Přesuny o přestávkách", .moving)
            } footer: {
                Text(
                    "Na konci hodiny dostaneš upozornění, jen když jdeš do jiné učebny. Po delším volnu deset minut před začátkem."
                )
            }
            Section {
                option("Živá aktivita", .live)
            } footer: {
                Text(
                    "Na zamčené obrazovce a v Dynamic Islandu uvidíš předmět, učebnu a odpočet. Od iOS 26 si otevřením aplikace naplánuješ živou aktivitu pro nejbližší hodinu. Při spuštění se ozve upozornění."
                )
            }
            if let error = bell.error ?? store.backgroundError {
                Section { Text(error).font(.footnote).foregroundStyle(Palette.orange) }
            }
        }
        .disabled(bell.configuring || store.fetching)
        .navigationTitle("Učebny a další hodina")
        .navigationBarTitleDisplayMode(.inline)
    }
}

final class NotificationPresenter: NSObject, UNUserNotificationCenterDelegate {
    @MainActor static let shared = NotificationPresenter()
    func userNotificationCenter(_ center: UNUserNotificationCenter, willPresent notification: UNNotification)
        async -> UNNotificationPresentationOptions
    {
        let id = notification.request.identifier
        return id.hasPrefix("room.") || id.hasPrefix("move.") ? [.banner, .list, .sound] : []
    }
}
