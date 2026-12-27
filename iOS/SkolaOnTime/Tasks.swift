import SwiftUI

struct TasksScreen: View {
    @Environment(SchoolStore.self) private var store
    @State private var completed = false
    @State private var detail: Assignment?
    @State private var creating = false
    var body: some View {
        let items = store.entries.filter { store.planner.done($0) == completed }
        Screen {
            Picker("Stav", selection: $completed) {
                Text("Čeká").tag(false)
                Text("Hotovo").tag(true)
            }.pickerStyle(.segmented)
            Issue(area: .tasks)
            if items.isEmpty && !store.fetching && store.issues[.tasks] == nil {
                Empty(title: completed ? "Zatím nic hotového" : "Všechno vyřízeno", icon: "checkmark.circle")
            }
            if !items.isEmpty {
                Rows {
                    ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                        if index > 0 { RowDivider(inset: 36) }
                        TaskLine(item: item) { detail = item }
                    }
                }
            }
            if store.moreTasks {
                Button {
                    Task { await store.nextTasks() }
                } label: {
                    if store.loadingMore { ProgressView() } else { Text("Načíst další úkoly") }
                }.disabled(store.loadingMore || store.fetching).frame(maxWidth: .infinity)
            }
            Button {
                creating = true
            } label: {
                Label("Přidat úkol", systemImage: "plus").font(.body.weight(.medium)).frame(minHeight: 44)
            }.buttonStyle(.plain).foregroundStyle(Palette.brand)
            Text("Odškrtnutím úkol neodevzdáš do Školy Online.").font(.footnote)
                .foregroundStyle(.secondary).padding(.horizontal, 4)
        }
        .sheet(isPresented: $creating) { NavigationStack { TaskEditor(item: nil) } }
        .sheet(item: $detail) { item in NavigationStack { TaskDetail(item: item) } }
    }
}
struct TaskLine: View {
    @Environment(SchoolStore.self) private var store
    let item: Assignment
    let open: () -> Void
    var body: some View {
        let done = store.planner.done(item)
        let late = item.overdue(store.now) && !done
        HStack(alignment: .center, spacing: 4) {
            Button {
                store.toggle(item)
            } label: {
                Image(systemName: done ? "checkmark.circle.fill" : "circle")
                    .font(.system(size: 21, weight: .regular)).foregroundStyle(
                        done ? Palette.brand : Color.secondary.opacity(0.6)
                    )
                    .frame(width: 44, height: 48).contentShape(Rectangle())
            }.buttonStyle(.plain).disabled(item.closed)
                .accessibilityLabel((done ? "Splněno, " : "Označit jako hotové, ") + item.title)
                .accessibilityValue(item.closed ? "Stav ze školy" : done ? "Ano" : "Ne")
                .sensoryFeedback(.selection, trigger: done)
            Button(action: open) {
                AdaptiveRow {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(item.title).font(.body.weight(.medium)).strikethrough(done)
                        Text(
                            item.subject.name
                                + (item.kind == .exam ? " · Test" : item.kind == .personal ? " · Vlastní" : "")
                        )
                        .font(.footnote).foregroundStyle(.secondary)
                    }.frame(maxWidth: .infinity, alignment: .leading)
                    if let due = item.due {
                        VStack(alignment: .trailing, spacing: 4) {
                            Text(SchoolTime.label(due, relativeTo: store.now)).font(.footnote.bold())
                            if late {
                                Text("Po termínu").font(.caption)
                            } else if item.hasTime {
                                Text(SchoolTime.format(due, "H:mm")).font(.caption.monospacedDigit())
                            }
                        }.foregroundStyle(
                            late
                                ? Palette.red
                                : !done && SchoolTime.same(due, store.now) ? Palette.brand : Color.secondary)
                    }
                }.padding(.vertical, 14).contentShape(Rectangle())
            }.buttonStyle(.plain)
        }.padding(.leading, -12)
    }
}
struct TaskDetail: View {
    @Environment(SchoolStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    let item: Assignment
    @State private var confirm = false
    var body: some View {
        let value = store.planner.entries.first(where: { $0.id == item.id }) ?? item
        List {
            Section {
                HStack {
                    Text(value.title).font(.headline)
                }
                LabeledContent("Předmět", value: value.subject.name)
                if let due = value.due {
                    LabeledContent(
                        "Termín",
                        value: SchoolTime.format(due, value.hasTime ? "d. M. yyyy · H:mm" : "d. M. yyyy"))
                }
                if !value.state.isEmpty { LabeledContent("Ve škole", value: value.state) }
            }
            if !value.detail.isEmpty { Section("Zadání") { Text(value.detail).textSelection(.enabled) } }
            if !value.closed {
                Section {
                    Toggle(
                        "Hotovo v aplikaci",
                        isOn: Binding(get: { store.planner.done(value) }, set: { _ in store.toggle(value) })
                    ).tint(Palette.brand)
                } footer: {
                    if value.kind != .personal { Text("Tady nic neodevzdáváš. Škola tuto změnu neuvidí.") }
                }
            }
            if value.kind == .personal {
                NavigationLink("Upravit úkol") { TaskEditor(item: value) }
                Button("Smazat úkol", role: .destructive) { confirm = true }
            }
        }.navigationTitle(value.kind == .exam ? "Test" : "Úkol").navigationBarTitleDisplayMode(.inline).toolbar
        { ToolbarItem(placement: .confirmationAction) { DoneButton() } }
        .confirmationDialog("Smazat úkol?", isPresented: $confirm, titleVisibility: .visible) {
            Button("Smazat", role: .destructive) {
                store.remove(value)
                dismiss()
            }
            Button("Zrušit", role: .cancel) {}
        }
    }
}
struct TaskEditor: View {
    @Environment(SchoolStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    var item: Assignment?
    @State private var title = ""
    @State private var subject = Subject.personal
    @State private var detail = ""
    @State private var date = Date.now
    @State private var timed = false
    @State private var dirty = false
    @State private var discard = false
    @State private var ready = false
    @FocusState private var nameFocused: Bool
    private var clean: String { title.trimmingCharacters(in: .whitespacesAndNewlines) }
    private var due: Date { timed ? date : SchoolTime.day(date) }
    private var changed: Bool {
        dirty || title != (item?.title ?? "") || detail != (item?.detail ?? "")
            || subject != (item?.subject ?? .personal)
    }
    var body: some View {
        Form {
            Section {
                TextField("Název úkolu", text: $title, axis: .vertical).focused($nameFocused)
                Picker("Předmět", selection: $subject) {
                    Text("Osobní").tag(Subject.personal)
                    ForEach(store.subjects) { s in Text(s.name).tag(s) }
                    if subject != .personal && !store.subjects.contains(subject) {
                        Text(subject.name).tag(subject)
                    }
                }
                DatePicker("Termín", selection: $date, displayedComponents: .date)
                Toggle("Přesný čas", isOn: $timed)
                if timed { DatePicker("Čas", selection: $date, displayedComponents: .hourAndMinute) }
                TextField("Poznámka", text: $detail, axis: .vertical).lineLimit(3...10)
            } footer: {
                Text(
                    store.demoMode
                        ? "V ukázce se tvé změny po ukončení smažou."
                        : "Úkol se uloží pouze do tohoto zařízení.")
            }
        }
        .navigationTitle(item == nil ? "Nový úkol" : "Upravit úkol").navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden()
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                Button("Zrušit") { if changed { discard = true } else { dismiss() } }
            }
            ToolbarItem(placement: .confirmationAction) {
                Button("Uložit") {
                    let value = Assignment(
                        id: item?.id ?? "local-" + UUID().uuidString, subject: subject, title: clean,
                        detail: detail, due: due, kind: .personal)
                    store.save(value)
                    dismiss()
                }.disabled(clean.isEmpty)
            }
        }
        .interactiveDismissDisabled(changed)
        .confirmationDialog("Zahodit změny?", isPresented: $discard, titleVisibility: .visible) {
            Button("Zahodit", role: .destructive) { dismiss() }
            Button("Pokračovat v úpravách", role: .cancel) {}
        }
        .onAppear {
            guard !ready else { return }
            title = item?.title ?? ""
            detail = item?.detail ?? ""
            subject = item?.subject ?? .personal
            date = item?.due ?? SchoolTime.plus(1, store.now)
            timed = item?.hasTime ?? false
            ready = true
            nameFocused = item == nil
        }
        .onChange(of: date) {
            if ready {
                dirty =
                    item != nil
                    ? item?.due != due : !SchoolTime.same(date, SchoolTime.plus(1, store.now)) || timed
            }
        }
        .onChange(of: timed) {
            if ready {
                dirty =
                    timed != (item?.hasTime ?? false) || (item?.due.map { !SchoolTime.same($0, date) } ?? false)
            }
        }
    }
}
