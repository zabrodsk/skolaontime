import SwiftUI
import UserNotifications

enum BellOption: String, Codable, Hashable {
    case reassigned, moving, live
}

@MainActor @Observable
final class SchoolBell {
    private struct Saved: Codable {
        let scope: String
        var options: Set<BellOption> = []
        var rooms = RoomHistory()
    }

    private let vault = Keychain("cz.skolaontime.ios.bell.v1")
    private let center = UNUserNotificationCenter.current()
    private var state: Saved?
    private var generation = UUID()
    private var activeID: String?
    private var schedule: [String: [BellSlot]] = [:]
    private var syncing = false
    private var needsSync = false
    var error: String?
    var configuring = false
    var whileLocked = false
    var enabled: Bool { state?.options.isEmpty == false }
    var scope: String? { state?.scope }
    var preferredScope: String? { (try? saved())?.scope }
    func on(_ option: BellOption) -> Bool { state?.options.contains(option) == true }

    private func saved() throws -> Saved? {
        guard let data = try vault.value() else { return nil }
        return try JSONDecoder().decode(Saved.self, from: data)
    }
    private func persist(_ value: Saved) throws {
        if value.options.isEmpty {
            try vault.remove()
        } else {
            try vault.save(JSONEncoder().encode(value), afterUnlock: value.options.contains(.reassigned))
        }
        state = value
    }
    func activate(_ selected: String, locked: Bool) async {
        guard state?.scope != selected else {
            whileLocked = locked
            return
        }
        let token = UUID()
        generation = token
        state = nil
        schedule = [:]
        activeID = nil
        error = nil
        whileLocked = locked
        do {
            let old = try saved()
            if let old, old.scope != selected {
                try vault.remove()
                await cancelAll()
            }
            guard generation == token else { return }
            state = old?.scope == selected ? old : Saved(scope: selected)
        } catch { self.error = "Nastavení rozvrhu se nepodařilo načíst." }
    }
    func reset() async {
        generation = UUID()
        state = nil
        schedule = [:]
        activeID = nil
        whileLocked = false
        do { try vault.remove() } catch { self.error = error.localizedDescription }
        await cancelAll()
    }
    private func cancelAll() async {
        center.removeAllPendingNotificationRequests()
        center.removeAllDeliveredNotifications()
        await LiveLesson.endAll()
    }
    func configure(_ option: BellOption, _ desired: Bool) async {
        guard !configuring, var value = state else { return }
        let token = generation
        configuring = true
        defer { configuring = false }
        do {
            if desired {
                if option == .live {
                    guard LiveLesson.supported else {
                        error = "Povol živé aktivity v Nastavení iPhonu pro aplikaci Škola OnTime."
                        return
                    }
                } else {
                    let allowed = try await center.requestAuthorization(options: [.alert, .sound])
                    guard token == generation else { return }
                    guard allowed else {
                        error = "Povol oznámení pro aplikaci Škola OnTime v Nastavení iPhonu."
                        return
                    }
                }
                value.options.insert(option)
            } else {
                value.options.remove(option)
            }
            if option == .reassigned { value.rooms = RoomHistory() }
            try persist(value)
            error = nil
            activeID = nil
            if !desired && option == .live { await LiveLesson.endAll() }
            if !desired && option == .moving {
                let pending = await center.pendingNotificationRequests()
                guard token == generation else { return }
                center.removePendingNotificationRequests(
                    withIdentifiers: pending.map(\.identifier).filter { $0.hasPrefix("move.") })
            }
        } catch { self.error = "Nastavení se nepodařilo uložit." }
    }

    func sync(current: Schedule?, following: Schedule?, at now: Date) async -> Bool {
        guard enabled, !Task.isCancelled else { return false }
        let monday = SchoolTime.monday(now)
        let week = SchoolTime.key(monday)
        let next = SchoolTime.key(SchoolTime.plus(7, monday))
        schedule = schedule.filter { $0.key == week || $0.key == next }
        if let current { schedule[week] = BellSlot.plan(current) }
        if let following { schedule[next] = BellSlot.plan(following) }
        if syncing {
            needsSync = true
            return false
        }
        syncing = true
        defer { syncing = false }
        var reported = false
        repeat {
            needsSync = false
            let token = generation
            guard var value = state, enabled else { break }
            let slots = schedule.keys.sorted().flatMap { schedule[$0] ?? [] }
            do {
                if on(.reassigned) {
                    var updates: [RoomMove] = []
                    for key in schedule.keys.sorted() {
                        updates += value.rooms.record(schedule[key]!, week: key, now: now)
                    }
                    for move in updates {
                        guard token == generation, on(.reassigned) else { return reported }
                        let note = UNMutableNotificationContent()
                        note.title = "Změna učebny"
                        note.body = move.body
                        note.sound = .default
                        note.threadIdentifier = "rooms"
                        try await center.add(
                            UNNotificationRequest(
                                identifier: "room." + move.slot.lessonKey, content: note, trigger: nil))
                        reported = true
                    }
                    guard token == generation, state?.options == value.options else { return reported }
                    if value.rooms != state?.rooms { try persist(value) }
                }
                if on(.live), schedule[week] != nil {
                    let slot = BellSlot.next(slots, at: now)
                    let foreground = UIApplication.shared.applicationState == .active
                    do {
                        activeID = try await LiveLesson.reconcile(slot, now: now, foreground: foreground)
                        if !LiveLesson.supported { error = "Živé aktivity jsou v Nastavení vypnuté." }
                    } catch {
                        activeID = nil
                        self.error = "Živou aktivitu teď nejde spustit. Zkus znovu otevřít aplikaci Škola OnTime."
                    }
                }
                guard token == generation, on(.moving) else { continue }
                try await reminders(slots, except: activeID, now: now, token: token)
            } catch {
                if token == generation {
                    self.error = "Upozornění na učebnu se nepodařilo připravit. Zkus obnovit rozvrh."
                }
            }
        } while needsSync
        return reported
    }

    private func reminders(_ slots: [BellSlot], except liveKey: String?, now: Date, token: UUID) async throws {
        let pending = await center.pendingNotificationRequests()
        guard token == generation, on(.moving) else { return }
        let previous = Dictionary(
            uniqueKeysWithValues: pending.filter { $0.identifier.hasPrefix("move.") }.map {
                ($0.identifier, $0)
            })
        var desired: [String: BellSlot] = [:]
        for slot in slots.filter({ $0.moving && $0.breakStart > now && $0.lessonKey != liveKey }).prefix(56) {
            desired["move." + slot.week + "." + slot.lessonKey] = slot
        }
        let obsolete = previous.keys.filter { id in
            desired[id] == nil && schedule.keys.contains { id.hasPrefix("move." + $0 + ".") }
        }
        center.removePendingNotificationRequests(withIdentifiers: Array(obsolete))
        for (id, slot) in desired {
            guard token == generation, on(.moving) else { return }
            if let old = previous[id], old.content.body == slot.label,
                (old.trigger as? UNCalendarNotificationTrigger)?.nextTriggerDate() == slot.breakStart
            {
                continue
            }
            let content = UNMutableNotificationContent()
            content.title = "Přesun do " + slot.room
            content.body = slot.label
            content.sound = .default
            let components = SchoolTime.calendar.dateComponents(
                [.timeZone, .year, .month, .day, .hour, .minute, .second], from: slot.breakStart)
            let when = UNCalendarNotificationTrigger(dateMatching: components, repeats: false)
            try await center.add(UNNotificationRequest(identifier: id, content: content, trigger: when))
            if token != generation || !on(.moving) {
                center.removePendingNotificationRequests(withIdentifiers: [id])
            }
        }
    }

    func tick(at now: Date, resumed: Bool) async {
        guard enabled, on(.live), !syncing, !schedule.isEmpty else { return }
        let next = BellSlot.next(schedule.keys.sorted().flatMap { schedule[$0] ?? [] }, at: now)
        if resumed || next?.lessonKey != activeID {
            _ = await sync(current: nil, following: nil, at: now)
        }
    }
}
