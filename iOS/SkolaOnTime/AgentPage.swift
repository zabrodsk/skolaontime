import SwiftUI

@MainActor @Observable
final class AgentAlerts {
    private struct Saved: Codable {
        var scope: String
        var hook: Hook
        var ledger: ChangeLedger
    }
    private var current: Saved?
    private let vault = Keychain("cz.skolaontime.ios.alerts.v1")
    private var generation = UUID()
    var problem: String?
    var sending = false
    var hook: Hook? { current?.hook }
    var preferredScope: String? {
        guard let raw = try? vault.value() else { return nil }
        return (try? JSONDecoder().decode(Saved.self, from: raw))?.scope
    }
    var lastSuccess: Date? { current?.ledger.lastSuccess }
    var queued: Int { current?.ledger.pending.count ?? 0 }
    func activate(scope: String) {
        detach()
        do {
            if let raw = try vault.value(), let saved = try? JSONDecoder().decode(Saved.self, from: raw),
                saved.scope == scope
            {
                current = saved
            }
        } catch { problem = "Nastavení agenta se nepodařilo načíst." }
    }
    func detach() {
        generation = UUID()
        current = nil
        sending = false
        problem = nil
    }
    func remove() throws {
        try vault.remove()
        detach()
    }
    func configure(_ hook: Hook, scope: String, using snapshots: [Topic: Snapshot]) throws {
        let new = Saved(scope: scope, hook: hook, ledger: ChangeLedger(baseline: snapshots))
        try vault.save(JSONEncoder().encode(new))
        detach()
        current = new
    }
    func changed(_ snapshots: [Topic: Snapshot], sendNow: Bool = false) {
        guard var saved = current else { return }
        saved.ledger.record(snapshots, enabled: saved.hook.topics)
        if saved.ledger.baseline != current?.ledger.baseline {
            do {
                try vault.save(JSONEncoder().encode(saved))
                current = saved
            } catch {
                problem = "Změnu pro agenta nešlo uložit."
                return
            }
        }
        if sendNow && queued > 0 {
            let id = generation
            Task { if generation == id { await deliver() } }
        }
    }
    func deliver() async {
        guard !sending else { return }
        let id = generation
        sending = true
        defer { if id == generation { sending = false } }
        while let signal = current?.ledger.pending.first, let hook = current?.hook, id == generation,
            !Task.isCancelled
        {
            do {
                try await hook.send(signal)
                guard id == generation, var saved = current,
                    saved.ledger.pending.first?.eventId == signal.eventId
                else { return }
                saved.ledger.pending.removeFirst()
                saved.ledger.lastSuccess = .now
                try vault.save(JSONEncoder().encode(saved))
                current = saved
                problem = nil
            } catch {
                if id == generation {
                    problem = "Upozornění čeká na doručení. Zkusíme to při další aktualizaci."
                }
                return
            }
        }
    }
}
extension SchoolStore {
    var signals: [Topic: Snapshot] {
        var result: [Topic: Snapshot] = [:]
        if issues[.grades] == nil, term == Term.current(periods, at: now) {
            result[.grades] = .grades(courses, term: term)
        }
        if issues[.schedule] == nil { result[.timetable] = .timetable(schedule, now: now) }
        if issues[.tasks] == nil && taskPage == 1 {
            result[.homework] = Snapshot("", Snapshot.taskValues(homework))
        }
        if issues[.attendance] == nil, term == Term.current(periods, at: now) {
            result[.attendance] = .attendance(attendance, term: term)
        }
        result[.planner] = Snapshot("", Snapshot.taskValues(planner.entries) + [planner.checked.sorted()])
        return result
    }
}
struct AgentPage: View {
    @Environment(SchoolStore.self) private var store
    @State private var address = ""
    @State private var secret = ""
    @State private var topics: Set<Topic> = [.grades, .timetable, .homework]
    @State private var message = ""
    @State private var testing = false
    @State private var confirm = false
    var body: some View {
        let alerts = store.alerts
        Form {
            Section {
                DisclosureGroup("Grok Bot a Muse přes Mac") {
                    Text(
                        "Na Macu otevři SkolaOnTime Agent.command. Přihlas se, vyber oba agenty a spusť Škola OnTime Watch. Mac kontroluje změny každých pět minut."
                    )
                    Text("Grok Bot může reagovat přes webhook. Muse si upozornění vyzvedne při kontrole zpráv.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
            } footer: {
                Text(
                    "Agentům se posílá jen oblast změny, čas a náhodné ID. Jméno, známky i texty zůstávají soukromé."
                )
            }
            if store.demoMode {
                Section {
                    Text("Po přihlášení můžeš přidat i vlastní webhook. Ukázka nic neodesílá.")
                }
            } else if let hook = alerts.hook {
                Section("Zapnuto pro vybraného žáka") {
                    Text(hook.url.host ?? "").font(.headline)
                    ForEach(Topic.allCases.filter { hook.topics.contains($0) }, id: \.self) { t in
                        Label(t.name, systemImage: "checkmark")
                    }
                    if let time = alerts.lastSuccess {
                        LabeledContent("Poslední doručení", value: SchoolTime.format(time, "d. M. · HH:mm"))
                    }
                    if alerts.queued > 0 {
                        Button("Zkusit doručit znovu") { Task { await alerts.deliver() } }.disabled(
                            alerts.sending)
                    }
                    Button("Odeslat zkušební signál") {
                        testing = true
                        message = ""
                        Task {
                            do {
                                try await hook.send(Signal([], test: true))
                                message = "Webhook přijal zkušební signál."
                            } catch { message = "Webhook signál nepřijal. Zkontroluj adresu a klíč." }
                            testing = false
                        }
                    }.disabled(testing)
                    Button("Odpojit agenta", role: .destructive) {
                        do {
                            try alerts.remove()
                            store.requestRefresh()
                            message = ""
                        } catch { message = error.localizedDescription }
                    }
                }
            } else {
                Section {
                    SecureField("HTTPS adresa webhooku", text: $address).keyboardType(.URL)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                    SecureField("Klíč k webhooku", text: $secret)
                } header: {
                    Text("Přímo z iPhonu přes webhook")
                } footer: {
                    Text(
                        "Telefon odesílá upozornění při změně úkolu nebo při obnovení dat. Časy kontrol na pozadí řídí iOS. Použij klíč k webhooku, nikoli heslo do školy."
                    )
                }
                Section("O čem dát vědět") {
                    ForEach(Topic.allCases, id: \.self) { topic in
                        Toggle(
                            topic.name,
                            isOn: Binding(
                                get: { topics.contains(topic) },
                                set: { active in
                                    if active { topics.insert(topic) } else { topics.remove(topic) }
                                }))
                    }
                }
                if !address.isEmpty && !secret.isEmpty && candidate == nil {
                    Text(
                        "Vyber aspoň jednu oblast. Adresa musí používat HTTPS a nesmí obsahovat přihlášení, dotaz ani fragment. Klíč nesmí obsahovat mezery."
                    ).foregroundStyle(Palette.orange)
                }
                Button("Zapnout upozornění") { confirm = true }.disabled(candidate == nil || store.fetching)
                    .confirmationDialog(
                        "Odesílat vybrané změny na " + (candidate?.url.host ?? "") + "?", isPresented: $confirm,
                        titleVisibility: .visible
                    ) {
                        Button("Zapnout") {
                            guard let hook = candidate else { return }
                            do {
                                try alerts.configure(hook, scope: store.scope, using: store.signals)
                                store.requestRefresh()
                                secret = ""
                                address = ""
                                message = ""
                            } catch { message = error.localizedDescription }
                        }
                        Button("Zrušit", role: .cancel) {}
                    }
            }
            if !message.isEmpty { Text(message) }
            if let error = alerts.problem { Text(error).foregroundStyle(Palette.red) }
        }.navigationTitle("Osobní agenti").navigationBarTitleDisplayMode(.inline)
    }
    var candidate: Hook? { Hook.validate(address, key: secret, topics: topics) }
}
