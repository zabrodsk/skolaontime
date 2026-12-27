import SwiftUI

struct AttendanceScreen: View {
    @Environment(SchoolStore.self) private var store
    @State private var changing = false
    var body: some View {
        let total = store.attendance.reduce(0) { $0 + $1.total }
        let missed = store.attendance.reduce(0) { $0 + $1.missed }
        let personal = store.planner.personalLimit
        Screen {
            AdaptiveRow {
                PeriodMenu()
                Spacer()
                Button {
                    changing = true
                } label: {
                    Label("Hranice " + decimal(personal) + " %", systemImage: "slider.horizontal.3").font(
                        .subheadline.bold()
                    ).frame(minHeight: 40)
                }
            }
            Issue(area: .attendance)
            if store.fetching && store.attendance.isEmpty { ProgressView().frame(maxWidth: .infinity) }
            if store.attendance.isEmpty && !store.fetching && store.issues[.attendance] == nil {
                Empty(title: "Zatím bez údajů o docházce", icon: "calendar")
            }
            if total > 0 {
                AdaptiveRow {
                    Text(decimal(100 * Double(missed) / Double(total), 1) + " %").font(
                        .largeTitle.weight(.semibold)
                    ).monospacedDigit()
                    Spacer()
                    VStack(alignment: .trailing, spacing: 5) {
                        Text("\(missed) z \(total) hodin").font(.body.weight(.medium))
                        let unexcused = store.attendance.reduce(0) { $0 + $1.unexcused }
                        Text("Neomluveno · \(unexcused)").font(.footnote).foregroundStyle(
                            unexcused > 0 ? Palette.red : Color.secondary)
                    }
                }.accessibilityElement(children: .combine)
            }
            if !store.attendance.isEmpty {
                VStack(spacing: 8) {
                    RowDivider()
                    Rows {
                        ForEach(store.attendance) { item in

                            NavigationLink {
                                AttendanceDetail(item: item)
                            } label: {
                                AttendanceRow(item: item, personal: personal)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                    Text(
                        "Kde škola neuvádí limit, platí pro odhad tvoje hranice."
                    )
                    .font(.footnote).foregroundStyle(.secondary).frame(maxWidth: .infinity, alignment: .leading)
                    .padding(5)
                }
            }
        }
        .sheet(isPresented: $changing) {
            NavigationStack { LimitPage() }.presentationDetents([.medium, .large])
        }
    }
}
private struct LimitPage: View {
    @Environment(SchoolStore.self) private var store
    var body: some View {
        Form {
            Section {
                Stepper(
                    value: Binding(
                        get: { store.planner.personalLimit },
                        set: {
                            store.planner.personalLimit = $0
                            store.savePlanner()
                        }), in: 1...100
                ) {
                    Text("Moje hranice " + decimal(store.planner.personalLimit) + " %")
                }
            } footer: {
                Text(
                    "Platí pro předměty, u kterých škola nezveřejnila vlastní limit. Volba nemění pravidla školy."
                )
            }
        }.navigationTitle("Vlastní hranice").navigationBarTitleDisplayMode(.inline).toolbar {
            ToolbarItem(placement: .confirmationAction) { DoneButton() }
        }
    }
}
struct AttendanceRow: View {
    let item: Attendance
    let personal: Double
    var body: some View {
        let threshold = item.limit ?? personal
        let ratio = item.percentage ?? 0
        let color = ratio > threshold ? Palette.red : ratio >= threshold * 0.8 ? Palette.orange : Color.primary
        VStack(alignment: .leading, spacing: 5) {
            AdaptiveRow {
                Text(item.subject.name).font(.body.weight(.medium))
                Spacer(minLength: 0)
                Text(item.percentage.map { decimal($0, 1) + " %" } ?? "–").font(
                    .system(.headline, design: .default, weight: .semibold)
                ).foregroundStyle(color)
            }
            GeometryReader { geo in
                let maxPercent = max(40, threshold, ratio)
                ZStack(alignment: .leading) {
                    Capsule().fill(Palette.stroke).frame(height: 3)
                    Capsule().fill(color.opacity(0.65)).frame(
                        width: geo.size.width * max(0, ratio / maxPercent), height: 3)
                    Capsule().fill(.secondary).frame(width: 1, height: 9).offset(
                        x: (geo.size.width - 2) * threshold / maxPercent)
                }
            }.frame(height: 9).accessibilityHidden(true)
            AdaptiveRow {
                Text("\(item.missed) z \(item.total) hodin")
                Spacer()
                Text((item.limit == nil ? "Moje hranice " : "Školní limit ") + decimal(threshold) + " %")
            }.font(.caption).foregroundStyle(.secondary)
        }.rowSpacing().accessibilityElement(children: .combine)
    }
}
struct AttendanceDetail: View {
    @Environment(SchoolStore.self) private var store
    let item: Attendance
    @State private var missing = 0
    @State private var attending = 0
    var body: some View {
        let result = item.estimate(
            missing: missing, attending: attending, personal: store.planner.personalLimit)
        Form {
            Section("Podle školy") {
                LabeledContent("Zameškáno", value: "\(item.missed) z \(item.total) hodin")
                LabeledContent("Omluveno", value: String(item.excused))
                LabeledContent("Neomluveno", value: String(item.unexcused))
                if item.pending > 0 { LabeledContent("Nevyhodnoceno", value: String(item.pending)) }
                if item.ignored > 0 { LabeledContent("Nezapočítáno", value: String(item.ignored)) }
                LabeledContent(
                    item.limit == nil ? "Moje hranice" : "Školní limit", value: decimal(result.limit) + " %")
            }
            Section {
                Stepper("Vynechám · \(missing)", value: $missing, in: 0...100)
                Stepper("Zúčastním se · \(attending)", value: $attending, in: 0...200)
                LabeledContent("Odhad absence") {
                    Text(result.percentage.map { decimal($0, 2) + " %" } ?? "–").font(
                        .system(.title2, design: .default, weight: .semibold)
                    )
                    .foregroundStyle((result.percentage ?? 0) > result.limit ? Palette.red : Palette.brand)
                }
                if let spare = result.spare {
                    if spare == 0 {
                        Text("Další vynechanou hodinou už překročíš limit.")
                    } else if spare > 0 {
                        LabeledContent("Ještě můžeš vynechat", value: lessonCount(spare))
                    } else if let needed = result.needed {
                        LabeledContent("Hodin výuky potřebných k návratu do limitu", value: String(needed))
                    } else {
                        Text("Nulovou hranici už nelze splnit.")
                    }
                }
                if missing > 0 || attending > 0 {
                    Button("Vynulovat odhad") {
                        missing = 0
                        attending = 0
                    }
                }
            } header: {
                Text("Co když?")
            } footer: {
                Text("Každá další hodina se počítá i do celkového počtu hodin. O klasifikaci rozhoduje škola.")
            }
        }.navigationTitle(item.subject.name).navigationBarTitleDisplayMode(.inline)
    }
}

private func lessonCount(_ count: Int) -> String {
    String(count) + (count == 1 ? " hodinu" : count <= 4 ? " hodiny" : " hodin")
}
