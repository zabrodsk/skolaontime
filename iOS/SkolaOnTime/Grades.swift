import SwiftUI

struct PeriodMenu: View {
    @Environment(SchoolStore.self) private var store
    var body: some View {
        if store.periods.count > 1 {
            Menu {
                ForEach(store.periods) { item in
                    Button {
                        Task { await store.chooseTerm(item) }
                    } label: {
                        Label(item.name, systemImage: store.term == item ? "checkmark" : "calendar")
                    }
                }
            } label: {
                HStack {
                    Text(store.term.name)
                    Image(systemName: "chevron.down").font(.caption.bold())
                }.font(.subheadline.bold()).frame(minHeight: 40)
            }.disabled(store.fetching)
        } else {
            Text(store.term.name).font(.subheadline.weight(.medium)).foregroundStyle(.secondary)
        }
    }
}
struct GradesScreen: View {
    @Environment(SchoolStore.self) private var store
    @State private var bySubject = true
    @State private var search = ""
    var body: some View {
        let courses = store.courses.filter {
            search.isEmpty || $0.subject.name.localizedStandardContains(search)
                || $0.subject.abbr.localizedStandardContains(search)
        }
        let values = store.courses.compactMap(\.average)
        let mean = values.isEmpty ? nil : values.reduce(0, +) / Double(values.count)
        Screen {
            AdaptiveRow {
                PeriodMenu()
                Spacer()
                if let mean {
                    HStack(spacing: 6) {
                        Text("Průměr").font(.subheadline).foregroundStyle(.secondary)
                        Text(decimal(mean, 2, pad: true)).font(
                            .system(.title3, design: .default, weight: .semibold)
                        ).foregroundStyle(Palette.brand)
                    }.accessibilityElement(children: .combine)
                }
            }
            Issue(area: .grades)
            Picker("Zobrazení", selection: $bySubject) {
                Text("Předměty").tag(true)
                Text("Podle data").tag(false)
            }.pickerStyle(.segmented)
            if store.fetching && store.courses.isEmpty {
                ProgressView().frame(maxWidth: .infinity)
            } else if courses.isEmpty && store.issues[.grades] == nil {
                Empty(title: search.isEmpty ? "Zatím žádné známky" : "Žádné výsledky", icon: "graduationcap")
            } else if bySubject {
                Rows {
                    ForEach(Array(courses.enumerated()), id: \.element.id) { index, course in
                        if index > 0 { RowDivider() }
                        NavigationLink {
                            CourseDetail(course: course)
                        } label: {
                            CourseRow(course: course)
                        }
                        .buttonStyle(.plain)
                    }
                }
                Text(
                    "V celkovém průměru má každý číselně hodnocený předmět stejnou váhu."
                )
                .font(.footnote).foregroundStyle(.secondary).padding(.horizontal, 4)
            } else {
                let latest = store.recent.filter { pair in courses.contains { $0.id == pair.0.id } }
                if latest.isEmpty && !courses.isEmpty {
                    Empty(title: "Zatím žádné známky", icon: "graduationcap")
                }
                Rows {
                    ForEach(Array(latest.enumerated()), id: \.offset) { index, pair in
                        if index > 0 { RowDivider(inset: 46) }
                        NavigationLink {
                            MarkDetail(mark: pair.1, subject: pair.0.subject)
                        } label: {
                            MarkLine(mark: pair.1, course: pair.0)
                        }.buttonStyle(.plain)
                    }
                }
            }
        }.searchable(text: $search, prompt: "Najít předmět")
    }
}
struct CourseRow: View {
    let course: Course
    var body: some View {
        AdaptiveRow {

            VStack(alignment: .leading, spacing: 4) {
                Text(course.subject.name).font(.body.weight(.medium))
                if course.marks.isEmpty {
                    Text("Bez známek").font(.footnote).foregroundStyle(.secondary)
                } else {
                    Text(course.marks.prefix(5).map(\.text).joined(separator: "   ")).font(
                        .subheadline.monospacedDigit()
                    ).foregroundStyle(.secondary)
                        .accessibilityLabel(
                            "Poslední známky " + course.marks.prefix(5).map(\.text).joined(separator: ", "))
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            Text(course.label).font(.body.weight(.semibold)).foregroundStyle(
                Color.primary
            ).monospacedDigit()
                .accessibilityLabel("Průměr " + course.label)
        }.rowSpacing().accessibilityElement(children: .combine)
    }
}
struct MarkLine: View {
    @Environment(SchoolStore.self) private var store
    let mark: Mark
    var course: Course? = nil
    var body: some View {
        AdaptiveRow {
            MarkValue(text: mark.text)
            VStack(alignment: .leading, spacing: 4) {
                Text(course?.subject.name ?? mark.title).font(.body.weight(.medium))
                if course != nil {
                    Text(mark.title).font(.subheadline).foregroundStyle(.secondary)
                } else if !mark.teacher.isEmpty {
                    Text(mark.teacher).font(.subheadline).foregroundStyle(.secondary)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            VStack(alignment: .trailing, spacing: 4) {
                Text(SchoolTime.label(mark.date, relativeTo: store.now)).font(.footnote.weight(.medium))
                if let weight = mark.weight { Text("Váha " + decimal(weight)).font(.caption) }
            }.foregroundStyle(.secondary)
        }.rowSpacing().accessibilityElement(children: .combine)
    }
}
struct CourseDetail: View {
    let course: Course
    @State private var simulate = false
    var body: some View {
        List {
            Section {
                HStack {

                    Text(course.official.isEmpty ? "Spočítaný průměr" : "Průměr ze školy").font(.headline)
                    Spacer()
                    Text(course.label).font(.system(.largeTitle, design: .default, weight: .semibold))
                        .foregroundStyle(Color.primary)
                }.padding(.vertical, 4)
                if course.stats.average != nil {
                    Button {
                        simulate = true
                    } label: {
                        Label("Spočítat další známku", systemImage: "slider.horizontal.3").font(.headline)
                            .frame(minHeight: 36)
                    }
                }
            } footer: {
                if course.scale != "marks" {
                    Text("Bodové a procentní hodnocení zobrazujeme v původní stupnici.")
                } else if course.stats.average == nil {
                    Text("Pro výpočet potřebuješ číselnou známku s kladnou váhou.")
                }
            }
            Section("Hodnocení") {
                if course.marks.isEmpty { Text("Zatím bez hodnocení.").foregroundStyle(.secondary) }
                ForEach(course.marks) { mark in
                    NavigationLink {
                        MarkDetail(mark: mark, subject: course.subject)
                    } label: {
                        MarkLine(mark: mark)
                    }
                    .listRowInsets(.init(top: 0, leading: 16, bottom: 0, trailing: 14))
                }
            }
        }.navigationTitle(course.subject.name).navigationBarTitleDisplayMode(.inline)
            .sheet(isPresented: $simulate) { NavigationStack { GradeSimulator(course: course) } }
    }
}
struct MarkDetail: View {
    let mark: Mark
    let subject: Subject
    var body: some View {
        List {
            Section {
                AdaptiveRow {
                    MarkValue(text: mark.text)
                    Text(mark.title).font(.headline)
                }
                LabeledContent("Datum", value: SchoolTime.format(mark.date, "d. M. yyyy"))
                if let weight = mark.weight { LabeledContent("Váha", value: decimal(weight)) }
                if let value = mark.value { LabeledContent("Hodnota do průměru", value: decimal(value)) }
                if !mark.teacher.isEmpty { LabeledContent("Vyučující", value: mark.teacher) }
            }
            if !mark.note.isEmpty { Section("Komentář") { Text(mark.note).textSelection(.enabled) } }
        }.navigationTitle(subject.name).navigationBarTitleDisplayMode(.inline)
    }
}
struct GradeSimulator: View {
    let course: Course
    @State private var grade = 1
    @State private var weight: Double = 2
    @State private var target: Double = 1.5
    @Environment(\.dynamicTypeSize) private var size
    var body: some View {
        let stats = course.stats
        let projected = stats.adding(Double(grade), weight: weight)
        let required = stats.required(for: target, weight: weight)
        Form {
            Section {
                AdaptiveRow {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Teď").font(.subheadline).foregroundStyle(.secondary)
                        Text(stats.average.map { decimal($0, 2, pad: true) } ?? "–").font(
                            .system(.title, design: .default, weight: .semibold))
                    }
                    Spacer()
                    Image(systemName: size.isAccessibilitySize ? "arrow.down" : "arrow.right").font(.title2)
                        .foregroundStyle(.secondary)
                    Spacer()
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Po známce").font(.subheadline).foregroundStyle(.secondary)
                        Text(projected.map { decimal($0, 2, pad: true) } ?? "–").font(
                            .system(.title, design: .default, weight: .semibold)
                        )
                        .foregroundStyle(Palette.brand).contentTransition(.numericText())
                    }
                }.monospacedDigit().padding(.vertical, 5)
            } header: {
                Text(course.subject.name)
            } footer: {
                if course.estimate {
                    Text(
                        "Odhad vychází jen ze známek se známou hodnotou a váhou. Škola uvádí průměr "
                            + course.label + ".")
                } else {
                    Text("Výpočet používá váhy známek. Výslednou známku určuje vyučující.")
                }
            }
            Section("Co když dostanu…") {
                Picker("Další známka", selection: $grade) {
                    ForEach(1...5, id: \.self) { n in Text(String(n)).tag(n) }
                }
                .pickerStyle(.segmented).padding(.vertical, 4)
                Stepper(value: $weight, in: 0.25...100, step: 0.25) { Text("Váha " + decimal(weight)) }
                LazyVGrid(
                    columns: Array(
                        repeating: GridItem(.flexible(), spacing: 6), count: size.isAccessibilitySize ? 3 : 5),
                    spacing: 6
                ) {
                    ForEach([1, 2, 3, 5, 10], id: \.self) { w in
                        let picked = Double(w) == weight
                        Button {
                            weight = Double(w)
                        } label: {
                            Text("×" + String(w))
                                .font(.subheadline.weight(.semibold))
                                .lineLimit(1).minimumScaleFactor(0.75)
                                .foregroundStyle(picked ? Palette.brand : Color.secondary)
                                .frame(maxWidth: .infinity, minHeight: 44)
                                .background(
                                    (picked ? Palette.brand : Color.secondary).opacity(0.14), in: Capsule())
                        }.buttonStyle(.plain)
                            .accessibilityLabel("Váha " + String(w))
                            .accessibilityAddTraits(picked ? .isSelected : [])
                    }
                }
            }
            Section("Jak dosáhnout cíle") {
                Stepper(value: $target, in: 1...5, step: 0.05) {
                    Text("Průměr nejvýš " + decimal(target, 2, pad: true))
                }
                if let required {
                    Label(
                        required == 5
                            ? "Stačí jakákoli známka."
                            : required == 1 ? "Potřebuješ jedničku." : "Stačí \(required) nebo lepší známka.",
                        systemImage: "checkmark.circle.fill"
                    ).foregroundStyle(Palette.brand)
                } else {
                    Label("Jedna známka s touto váhou nestačí.", systemImage: "info.circle").foregroundStyle(
                        Palette.orange)
                }
            }
        }.navigationTitle("Co když?").navigationBarTitleDisplayMode(.inline).toolbar {
            ToolbarItem(placement: .confirmationAction) { DoneButton() }
        }
    }
}
