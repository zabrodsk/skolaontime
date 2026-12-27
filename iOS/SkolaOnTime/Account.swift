import SwiftUI

struct AccountPage: View {
    @Environment(SchoolStore.self) private var store
    @State private var confirm = false
    var body: some View {
        if store.demoMode {
            LoginPage()
        } else {
            List {
                if let profile = store.profile {
                    Section {
                        Label(profile.name, systemImage: "person.circle.fill").font(.headline)
                        Text(profile.school)
                        if let synced = store.lastSync {
                            LabeledContent("Poslední načtení", value: SchoolTime.format(synced, "d. M. · H:mm"))
                        }
                        Button {
                            Task { await store.refresh() }
                        } label: {
                            Label("Aktualizovat", systemImage: "arrow.clockwise")
                        }.disabled(store.fetching)
                    }
                    if profile.parent {
                        Section("Žáci") { StudentChoices() }
                    }
                }
                NoticeSettings()
                Section("Osobní agenti") {
                    NavigationLink {
                        AgentPage()
                    } label: {
                        Label("Upozornění agentům", systemImage: "antenna.radiowaves.left.and.right")
                    }
                }
                Section {
                    Button("Odhlásit se", role: .destructive) { confirm = true }
                } footer: {
                    Text(
                        "Aplikace má ke Škole Online přístup jen pro čtení. Vlastní úkoly zůstanou v zařízení a uvidíš je po dalším přihlášení ke stejnému účtu."
                    )
                }
            }.navigationTitle("Můj účet").navigationBarTitleDisplayMode(.inline).toolbar {
                ToolbarItem(placement: .confirmationAction) { DoneButton() }
            }
            .confirmationDialog("Odhlásit z aplikace?", isPresented: $confirm, titleVisibility: .visible) {
                Button("Odhlásit se", role: .destructive) { Task { await store.logout() } }
                Button("Zrušit", role: .cancel) {}
            }
        }
    }
}
struct StudentChoices: View {
    @Environment(SchoolStore.self) private var store
    var body: some View {
        ForEach(store.profile?.students ?? []) { student in
            Button {
                Task { await store.select(student) }
            } label: {
                HStack {
                    VStack(alignment: .leading) {
                        Text(student.name).font(.headline).foregroundStyle(.primary)
                        if !student.group.isEmpty { Text(student.group).foregroundStyle(.secondary) }
                    }
                    Spacer()
                    if student.id == store.student?.id { Image(systemName: "checkmark") }
                }.frame(minHeight: 44)
            }.disabled(store.fetching)
        }
    }
}
struct StudentPicker: View {
    @Environment(SchoolStore.self) private var store
    var body: some View {
        List {
            Section(store.profile?.school ?? "Škola Online") { StudentChoices() }
            Button("Odhlásit se", role: .destructive) { Task { await store.logout() } }
        }.navigationTitle("Vyber žáka")
    }
}
struct LoginPage: View {
    @Environment(SchoolStore.self) private var store
    @Environment(\.dismiss) private var dismiss
    var reconnect = false
    @State private var username = ""
    @State private var password = ""
    private enum Field { case name, password }
    @FocusState private var focus: Field?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                VStack(alignment: .leading, spacing: 10) {
                    Text("Škola OnTime").font(.system(.largeTitle, design: .default, weight: .semibold))
                    Text("Přihlas se žákovským nebo rodičovským účtem Školy Online.").font(.body)
                        .foregroundStyle(.secondary)
                }
                Rows {
                    TextField("Uživatelské jméno", text: $username).textContentType(.username)
                        .autocorrectionDisabled().textInputAutocapitalization(.never)
                        .focused($focus, equals: .name).submitLabel(.next).onSubmit { focus = .password }
                        .padding(18)
                    RowDivider()
                    SecureField("Heslo", text: $password).textContentType(.password).focused(
                        $focus, equals: .password
                    )
                    .submitLabel(.go).onSubmit(submit).padding(18)
                }.background(Palette.shade, in: RoundedRectangle(cornerRadius: 16))
                    .disabled(store.signingIn)
                if let problem = store.error {
                    Label(problem, systemImage: "exclamationmark.triangle").font(.subheadline).foregroundStyle(
                        Palette.red)
                }
                VStack(spacing: 14) {
                    Button(action: submit) {
                        HStack {
                            if store.signingIn { ProgressView().tint(.white) }
                            Text(store.signingIn ? "Přihlašuji…" : "Přihlásit se").font(.headline)
                        }.frame(maxWidth: .infinity)
                    }.primaryButton().disabled(!canSubmit)
                    Text(
                        "Heslo dostane jen Škola Online. Přihlášení si aplikace uloží do Klíčenky."
                    )
                    .font(.footnote).foregroundStyle(.secondary)
                }
                if reconnect {
                    Button("Znovu načíst účet") {
                        Task {
                            store.phase = .starting
                            await store.start()
                        }
                    }.disabled(store.signingIn)
                    Button("Odhlásit a přejít k ukázce", role: .destructive) { Task { await store.logout() } }
                        .disabled(store.signingIn)
                } else {
                    NavigationLink {
                        AgentPage()
                    } label: {
                        Text("Jak připojit agenta").font(.subheadline)
                    }
                }
            }.padding(24).frame(maxWidth: 520)
        }
        .frame(maxWidth: .infinity).background(Palette.paper)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if !reconnect {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Zavřít") { dismiss() }.disabled(store.signingIn)
                }
            }
        }
        .interactiveDismissDisabled(store.signingIn)
        .onDisappear {
            password = ""
            if !reconnect { store.error = nil }
        }
    }
    private var canSubmit: Bool {
        !username.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !password.isEmpty
            && !store.signingIn
    }
    private func submit() {
        guard canSubmit else { return }
        let name = username.trimmingCharacters(in: .whitespacesAndNewlines)
        let secret = password
        password = ""
        focus = nil
        Task { await store.signIn(name: name, password: secret) }
    }
}
struct MailPage: View {
    @Environment(SchoolStore.self) private var store
    var body: some View {
        List {
            if store.profile?.parent == true {
                Text("Zprávy patří k rodičovskému účtu a mohou se týkat všech dětí.").font(.footnote)
                    .foregroundStyle(.secondary)
            }
            if store.issues[.messages] != nil { Issue(area: .messages) }
            if store.loadingMail {
                ProgressView().frame(maxWidth: .infinity)
            } else if store.messages.isEmpty && store.issues[.messages] == nil {
                Empty(title: "Žádné zprávy", icon: "envelope.open")
            }
            ForEach(store.messages) { letter in
                NavigationLink {
                    LetterPage(letter: letter)
                } label: {
                    VStack(alignment: .leading, spacing: 5) {
                        AdaptiveRow {
                            if !letter.read {
                                Circle().fill(Palette.brand).frame(width: 8, height: 8).accessibilityLabel(
                                    "Nepřečteno ve škole")
                            }
                            Text(letter.sender).font(.subheadline.bold()).frame(
                                maxWidth: .infinity, alignment: .leading)
                            if let date = letter.date {
                                Text(SchoolTime.label(date, relativeTo: store.now)).font(.caption)
                                    .foregroundStyle(.secondary)
                            }
                        }
                        Text(letter.title).font(.body)
                    }.padding(.vertical, 4)
                }
            }
            if store.moreMail {
                Button("Další zprávy") { Task { await store.loadMail(more: true) } }.disabled(store.loadingMail)
            }
        }
        .navigationTitle("Zprávy").toolbar { ToolbarItem(placement: .confirmationAction) { DoneButton() } }
        .task { if !store.mailLoaded { await store.loadMail() } }
        .refreshable { await store.loadMail() }
    }
}
struct LetterPage: View {
    @Environment(SchoolStore.self) private var store
    let letter: Letter
    @State private var content: String?
    @State private var issue: String?
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 15) {
                Text(letter.title).font(.title2.bold())
                Text(letter.sender).font(.headline)
                if let date = letter.date {
                    Text(SchoolTime.format(date, "d. M. yyyy · H:mm")).font(.subheadline).foregroundStyle(
                        .secondary)
                }
                Divider()
                if let content {
                    Text(content.isEmpty ? "Bez textu" : content).textSelection(.enabled)
                } else if let issue {
                    Text(issue).foregroundStyle(Palette.red)
                } else {
                    ProgressView()
                }
                if !letter.attachments.isEmpty {
                    Text("Přílohy ve Škole Online").font(.headline)
                    ForEach(Array(letter.attachments.enumerated()), id: \.offset) { _, name in
                        Label(name, systemImage: "paperclip")
                    }
                }
            }.frame(maxWidth: 640, alignment: .leading).padding(20)
        }.navigationTitle("Zpráva").navigationBarTitleDisplayMode(.inline)
            .task {
                do { content = try await store.detail(letter) } catch { issue = error.localizedDescription }
            }
    }
}
