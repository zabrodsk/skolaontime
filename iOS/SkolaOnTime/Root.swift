import SwiftUI

struct Root: View {
    @Environment(SchoolStore.self) private var store
    @Environment(\.scenePhase) private var scene
    @State private var bellOpen = false
    var body: some View {
        @Bindable var model = store
        Group {
            switch store.phase {
            case .starting: ProgressView("Načítám přehled…")
            case .choosing: NavigationStack { StudentPicker() }
            case .reconnect: NavigationStack { LoginPage(reconnect: true) }
            case .ready:
                TabView(selection: $model.tab) {
                    ForEach(SchoolTab.allCases) { tab in
                        Tab(tab.rawValue, systemImage: tab.symbol, value: tab) {
                            NavigationStack {
                                Group {
                                    switch tab {
                                    case .today: TodayScreen()
                                    case .timetable: TimetableScreen()
                                    case .grades: GradesScreen()
                                    case .tasks: TasksScreen()
                                    case .attendance: AttendanceScreen()
                                    }
                                }
                                .navigationTitle(tab == .today ? "" : tab.rawValue)
                                .navigationBarTitleDisplayMode(tab == .today ? .inline : .large)
                                .toolbar {
                                    if store.demoMode {
                                        let marker = ToolbarItem(placement: .topBarLeading) {
                                            Text(
                                                tab == .today
                                                    ? "Ukázka · " + SchoolTime.format(store.now, "H:mm")
                                                    : "Ukázka"
                                            )
                                            .font(.subheadline).foregroundStyle(.secondary)
                                            .fixedSize().accessibilityLabel("Ukázková data")
                                        }
                                        if #available(iOS 26.0, macCatalyst 26.0, *) {
                                            marker.sharedBackgroundVisibility(.hidden)
                                        } else {
                                            marker
                                        }
                                    } else if store.fetching {
                                        ToolbarItem(placement: .topBarLeading) {
                                            ProgressView().accessibilityLabel("Aktualizuji")
                                        }
                                    }
                                    ToolbarItemGroup(placement: .topBarTrailing) {
                                        if tab == .today && !store.demoMode {
                                            Button {
                                                bellOpen = true
                                            } label: {
                                                Image(systemName: store.bell.enabled ? "bell.fill" : "bell")
                                            }.accessibilityLabel("Učebny a další hodina")
                                        }
                                        Button {
                                            store.mailOpen = true
                                        } label: {
                                            Image(systemName: "envelope")
                                        }.accessibilityLabel("Zprávy")
                                        Button {
                                            store.accountOpen = true
                                        } label: {
                                            if store.demoMode {
                                                Text("Přihlásit se").font(.subheadline.weight(.semibold))
                                            } else {
                                                Image(systemName: "person.crop.circle")
                                            }
                                        }.accessibilityLabel(store.demoMode ? "Přihlásit se" : "Můj účet")
                                    }
                                }
                            }.id(store.scope + tab.id)
                        }
                    }
                }
                .sheet(isPresented: $bellOpen) {
                    NavigationStack {
                        BellSettings().toolbar {
                            ToolbarItem(placement: .confirmationAction) { DoneButton() }
                        }
                    }
                }
                .sheet(isPresented: $model.accountOpen) { NavigationStack { AccountPage() } }
                .sheet(isPresented: $model.mailOpen) { NavigationStack { MailPage() } }
            }
        }

        .task(id: scene) {
            if scene == .background { store.requestRefresh() }
            guard scene == .active else { return }
            await store.start()
            await store.tick(resumed: true)
            if let sync = store.lastSync, Date().timeIntervalSince(sync) > (store.bell.enabled ? 60 : 300) {
                await store.refresh()
            }
            while !Task.isCancelled {
                do { try await Task.sleep(for: .seconds(20)) } catch { break }
                await store.tick()
                if store.watching, let sync = store.lastSync, Date().timeIntervalSince(sync) > 300 {
                    await store.refresh()
                } else {
                    await store.checkRoomSchedule()
                }
            }
        }
        .alert(
            "Úkoly",
            isPresented: Binding(
                get: { store.plannerError != nil }, set: { if !$0 { store.plannerError = nil } })
        ) {
            Button("Rozumím", role: .cancel) {}
        } message: {
            Text(store.plannerError ?? "")
        }
    }
}
