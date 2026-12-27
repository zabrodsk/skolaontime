import BackgroundTasks
import SwiftUI
import UserNotifications

/// Local notifications are independent from agent webhooks. Neither needs the
/// other, and no school text, grade or name is put on the Lock Screen.
@MainActor @Observable
final class PhoneUpdates {
    private struct Saved: Codable {
        let scope: String
        var ledger: ChangeLedger
    }
    private var current: Saved?
    private let vault = Keychain("cz.skolaontime.ios.notifications.v1")
    private var generation = UUID()
    private let topics: Set<Topic> = [.grades, .timetable, .homework, .attendance]
    var error: String?
    var requesting = false
    var enabled: Bool { current != nil }
    var lastSuccess: Date? { current?.ledger.lastSuccess }
    var preferredScope: String? {
        guard let raw = try? vault.value() else { return nil }
        return (try? JSONDecoder().decode(Saved.self, from: raw))?.scope
    }

    func activate(scope: String) {
        detach()
        do {
            if let raw = try vault.value() {
                let saved = try JSONDecoder().decode(Saved.self, from: raw)
                if saved.scope == scope { current = saved }
            }
        } catch { self.error = "Nastavení oznámení se nepodařilo načíst." }
    }
    func detach() {
        generation = UUID()
        requesting = false
        current = nil
        error = nil
    }
    func remove() throws {
        try vault.remove()
        detach()
        UNUserNotificationCenter.current().removeAllDeliveredNotifications()
    }
    private func persist(_ saved: Saved) throws {
        try vault.save(JSONEncoder().encode(saved))
        current = saved
    }
    func configure(_ desired: Bool, scope: String, snapshots: [Topic: Snapshot]) async {
        guard !requesting else { return }
        let token = generation
        requesting = true
        defer { if generation == token { requesting = false } }
        error = nil
        do {
            if !desired {
                try remove()
                return
            }
            let granted = try await UNUserNotificationCenter.current().requestAuthorization(options: [
                .alert, .sound,
            ])
            guard token == generation else { return }
            guard granted else {
                error = "Oznámení jsou vypnutá. Můžeš je povolit v Nastavení iPhonu."
                return
            }
            let values = snapshots.filter { topics.contains($0.key) }
            try persist(Saved(scope: scope, ledger: ChangeLedger(baseline: values)))
        } catch { if token == generation { self.error = "Nastavení oznámení se nepodařilo uložit." } }
    }
    func changed(_ snapshots: [Topic: Snapshot], reportedRoom: Bool) async {
        guard var saved = current else { return }
        let token = generation
        let old = saved.ledger.baseline
        saved.ledger.record(snapshots, enabled: topics)
        do {
            if old != saved.ledger.baseline { try persist(saved) }
            guard !saved.ledger.pending.isEmpty, !Task.isCancelled else { return }
            let eventIds = Set(saved.ledger.pending.map(\.eventId))
            var values = Set(saved.ledger.pending.flatMap(\.topics))
            if reportedRoom { values.remove(Topic.timetable.rawValue) }
            if values.isEmpty {
                saved.ledger.pending.removeAll()
                try persist(saved)
                return
            }
            let content = UNMutableNotificationContent()
            content.title = "Změna ve Škole Online"
            content.body = Topic.allCases.filter { values.contains($0.rawValue) }.map(\.name).joined(
                separator: " · ")
            content.sound = .default
            let identifier = saved.ledger.pending[0].eventId
            try await UNUserNotificationCenter.current().add(
                UNNotificationRequest(identifier: identifier, content: content, trigger: nil))
            guard token == generation, var latest = current else { return }
            latest.ledger.pending.removeAll { eventIds.contains($0.eventId) }
            latest.ledger.lastSuccess = .now
            try persist(latest)
            error = nil
        } catch {
            if token == generation {
                self.error = "Oznámení se nepodařilo doručit. Zkontroluj oprávnění v Nastavení."
            }
        }
    }
}

@MainActor
enum RefreshPlan {
    static let identifier = "cz.skolaontime.student.refresh"
    static func cancel() {
        BGTaskScheduler.shared.cancel(taskRequestWithIdentifier: identifier)
    }
    static func schedule() throws {
        let request = BGAppRefreshTaskRequest(identifier: identifier)
        request.earliestBeginDate = Date(timeIntervalSinceNow: 15 * 60)
        try BGTaskScheduler.shared.submit(request)
    }
}
extension SchoolStore {
    var watching: Bool { alerts.hook != nil || notices.enabled || bell.enabled }
    func requestRefresh() {
        guard phase == .ready, !demoMode else { return }
        if watching {
            do {
                try RefreshPlan.schedule()
                backgroundError = nil
            } catch {
                backgroundError =
                    "iOS teď aktualizace na pozadí nepovoluje. Zkontroluj Nastavení nebo otevři aplikaci Škola OnTime ručně."
            }
        } else {
            RefreshPlan.cancel()
            backgroundError = nil
        }
    }
    func backgroundSync() async {
        // Only a previously opted-in account can schedule this callback.
        // Leave Keychain restrictions intact while the phone is locked.
        try? RefreshPlan.schedule()
        guard !Task.isCancelled else { return }
        if !UIApplication.shared.isProtectedDataAvailable {
            await lockedRoomCheck()
            return
        }
        if phase == .starting { await start() }
        if phase == .choosing, let profile {
            let desired = bell.preferredScope ?? alerts.preferredScope ?? notices.preferredScope
            if let match = profile.students.first(where: { Self.scope(profile.id, $0.id) == desired }) {
                await select(match)
            }
        }
        guard phase == .ready, !Task.isCancelled else { return }
        guard watching, !demoMode else {
            RefreshPlan.cancel()
            return
        }
        await tick()
        if Date().timeIntervalSince(lastSync ?? .distantPast) >= 300 && !Task.isCancelled {
            await refresh()
        }
        requestRefresh()
    }
}

struct NoticeSettings: View {
    @Environment(SchoolStore.self) private var store
    var body: some View {
        let notices = store.notices
        Section {
            NavigationLink {
                BellSettings()
            } label: {
                Label("Učebny a další hodina", systemImage: "bell")
            }
            Toggle(
                "Ostatní změny",
                isOn: Binding(
                    get: { notices.enabled },
                    set: { desired in
                        let selected = store.scope
                        Task {
                            guard selected == store.scope, !store.demoMode, store.student != nil else { return }
                            await notices.configure(desired, scope: selected, snapshots: store.signals)
                            store.requestRefresh()
                        }
                    })
            ).disabled(notices.requesting || store.fetching)
            if let last = notices.lastSuccess {
                LabeledContent("Poslední oznámení", value: SchoolTime.format(last, "d. M. · HH:mm"))
            }
            if let error = notices.error { Text(error).foregroundStyle(Palette.red) }
            if let error = store.backgroundError { Text(error).foregroundStyle(Palette.orange) }
        } header: {
            Text("Oznámení")
        } footer: {
            Text(
                "Ostatní změny zahrnují známky, rozvrh, úkoly a absenci. V oznámení se zobrazí jen název oblasti."
            )
        }
    }
}
