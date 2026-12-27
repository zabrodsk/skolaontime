import SwiftUI

struct TimetableScreen: View {
    @Environment(SchoolStore.self) private var store
    @Environment(\.dynamicTypeSize) private var size
    @State private var showAll = false
    var body: some View {
        let start = SchoolTime.monday(store.viewedDay)
        let end = SchoolTime.plus(6, start)
        let previous = SchoolTime.monday(store.now)
        let allowedDays = (0...6).map { SchoolTime.plus($0, start) }
        let layout =
            size.isAccessibilitySize
            ? Array(repeating: GridItem(.flexible(), spacing: 3), count: 3)
            : Array(repeating: GridItem(.flexible(), spacing: 2), count: 7)
        Screen {
            VStack(spacing: 8) {
                HStack(spacing: 0) {
                    Button {
                        store.viewedDay = SchoolTime.plus(-7, store.viewedDay)
                    } label: {
                        Image(systemName: "chevron.left").frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("Předchozí týden").disabled(store.demoMode && start <= previous)
                    Spacer(minLength: 0)
                    VStack(spacing: 2) {
                        Text(SchoolTime.format(start, "d. M.") + " – " + SchoolTime.format(end, "d. M. yyyy"))
                            .font(.headline)
                        if !SchoolTime.same(store.viewedDay, store.now) {
                            Button("Dnes") {
                                store.viewedDay = store.now
                                showAll = false
                            }.font(.subheadline.bold()).padding(.top, 3)
                        }
                    }
                    Spacer(minLength: 0)
                    Button {
                        store.viewedDay = SchoolTime.plus(7, store.viewedDay)
                    } label: {
                        Image(systemName: "chevron.right").frame(width: 44, height: 44)
                    }
                    .accessibilityLabel("Další týden").disabled(store.demoMode && start >= previous)
                }
                LazyVGrid(columns: layout, spacing: 4) {
                    ForEach(allowedDays, id: \.self) { date in
                        let selected = SchoolTime.same(date, store.viewedDay)
                        let isToday = SchoolTime.same(date, store.now)
                        Button {
                            store.viewedDay = date
                            showAll = false
                        } label: {
                            VStack(spacing: 6) {
                                Text(SchoolTime.format(date, "EEE").capitalized).font(.caption)
                                    .foregroundStyle(isToday ? Palette.brand : Color.secondary)
                                Text(SchoolTime.format(date, "d")).font(
                                    .body.weight(selected ? .semibold : .regular)
                                )
                                .frame(minWidth: 34, minHeight: 34)
                                .foregroundStyle(
                                    selected ? Palette.paper : isToday ? Palette.brand : Color.primary
                                )
                                .background(selected ? Color.primary : .clear, in: Circle())
                            }.frame(maxWidth: .infinity).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                            .accessibilityLabel(SchoolTime.format(date, "EEEE d. MMMM"))
                            .accessibilityAddTraits(selected ? .isSelected : [])
                    }
                }
            }
            Picker("Období", selection: $showAll) {
                Text("Den").tag(false)
                Text("Celý týden").tag(true)
            }.pickerStyle(.segmented)
            if store.onCurrentWeek { Issue(area: .schedule) }
            if store.weekLoading || (store.fetching && store.lastSync == nil) {
                ProgressView().frame(maxWidth: .infinity)
            } else if let problem = store.weekError {
                Empty(title: "Rozvrh se nenačetl", icon: "calendar.badge.exclamationmark", detail: problem)
                Button("Zkusit znovu") { Task { await store.loadWeek() } }.frame(maxWidth: .infinity)
            } else if !(store.onCurrentWeek && store.issues[.schedule] != nil && store.schedule.lessons.isEmpty)
            {
                let dates =
                    showAll ? allowedDays.filter { !store.visibleWeek.on($0).isEmpty } : [store.viewedDay]
                if dates.isEmpty { Empty(title: "Tento týden bez hodin", icon: "calendar") }
                ForEach(dates, id: \.self) { date in
                    let lessons = store.visibleWeek.on(date)
                    let header = SchoolTime.format(date, "EEEE d. MMMM")
                    let remaining = lessons.filter { !$0.cancelled }
                    VStack(alignment: .leading, spacing: 9) {
                        Text(header.prefix(1).uppercased() + header.dropFirst()).font(
                            .system(.title3, design: .default, weight: .semibold)
                        ).accessibilityAddTraits(.isHeader)
                        if let last = remaining.last {
                            Text("Konec výuky v " + SchoolTime.clock(last.to)).font(.subheadline)
                                .foregroundStyle(.secondary)
                        }
                        Rows {
                            if lessons.isEmpty { Empty(title: "Žádná výuka", icon: "sun.max") }
                            ForEach(Array(lessons.enumerated()), id: \.element.id) { index, lesson in
                                if index > 0 { RowDivider(inset: 64) }
                                NavigationLink {
                                    LessonDetail(lesson: lesson)
                                } label: {
                                    LessonRow(lesson: lesson, now: store.now)
                                }
                                .buttonStyle(.plain)
                            }
                        }
                    }
                }
            }
        }.task(id: start) { await store.loadWeek() }
    }
}
struct LessonRow: View {
    let lesson: Lesson
    let now: Date
    var compact = false
    var body: some View {
        let active = lesson.isCurrent(now)
        let cancelled = lesson.cancelled
        AdaptiveRow {
            VStack(alignment: .leading, spacing: 4) {
                Text(SchoolTime.clock(lesson.from)).font(.subheadline.weight(.medium))
                    .foregroundStyle(active ? Palette.brand : Color.secondary)
                if !compact { Text(SchoolTime.clock(lesson.to)).font(.caption).foregroundStyle(.secondary) }
            }.monospacedDigit().frame(minWidth: 52, alignment: .leading)
            VStack(alignment: .leading, spacing: 4) {
                Text(lesson.subject.name).font(.body.weight(active ? .semibold : .medium))
                    .foregroundStyle(cancelled ? Color.secondary : Color.primary).strikethrough(cancelled)
                if lesson.status != .normal || active {
                    HStack(spacing: 5) {
                        if active { Text("Právě teď").foregroundStyle(Palette.brand) }
                        if lesson.status != .normal {
                            Text(lesson.status.rawValue).foregroundStyle(
                                cancelled ? Color.secondary : Palette.orange)
                        }
                    }.font(.footnote)
                } else if !compact && !lesson.teacher.isEmpty {
                    Text(lesson.teacher).font(.footnote).foregroundStyle(.secondary)
                }
            }.frame(maxWidth: .infinity, alignment: .leading)
            if !cancelled && !lesson.room.isEmpty {
                Text(lesson.room).font(.subheadline).multilineTextAlignment(.trailing).foregroundStyle(
                    .secondary)
            }
        }.rowSpacing().accessibilityElement(children: .combine)
    }
}
struct LessonDetail: View {
    @Environment(SchoolStore.self) private var store
    let lesson: Lesson
    var body: some View {
        let related = (store.homework + store.planner.entries + store.visibleWeek.exams).filter {
            $0.subject.id == lesson.subject.id && !store.planner.done($0) && !lesson.cancelled
        }
        List {
            Section {
                if lesson.status != .normal {
                    Label(lesson.status.rawValue, systemImage: "exclamationmark.circle").foregroundStyle(
                        Palette.orange)
                }
                Label(SchoolTime.format(lesson.date, "EEEE d. MMMM"), systemImage: "calendar")
                Label(lesson.time, systemImage: "clock")
                if !lesson.room.isEmpty { Label(lesson.room, systemImage: "mappin.and.ellipse") }
                if !lesson.teacher.isEmpty { Label(lesson.teacher, systemImage: "person") }
            }
            if !lesson.detail.isEmpty { Section("K hodině") { Text(lesson.detail).textSelection(.enabled) } }
            if !related.isEmpty {
                Section("K předmětu") {
                    ForEach(related) { item in
                        VStack(alignment: .leading, spacing: 5) {
                            Text(item.title).font(.headline)
                            if let date = item.due {
                                Text(SchoolTime.format(date, item.hasTime ? "d. M. · H:mm" : "d. M."))
                                    .foregroundStyle(.secondary)
                            }
                            if !item.detail.isEmpty { Text(item.detail).font(.subheadline) }
                        }
                    }
                }
            }
            if let course = store.courses.first(where: { $0.id == lesson.subject.id }) {
                NavigationLink {
                    CourseDetail(course: course)
                } label: {
                    HStack {
                        Text("Známky")
                        Spacer()
                        Text(course.label).foregroundStyle(.secondary)
                    }
                }
            }
        }.navigationTitle(lesson.subject.name).navigationBarTitleDisplayMode(.inline)
    }
}
