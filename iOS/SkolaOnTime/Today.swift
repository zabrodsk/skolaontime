import SwiftUI

struct TodayScreen: View {
    @Environment(SchoolStore.self) private var store
    @State private var selected: Assignment?
    var body: some View {
        let now = store.now
        let lessons = store.schedule.on(now)
        let featured = store.schedule.current(now) ?? store.schedule.next(now)
        let upcoming = lessons.filter { $0.to > SchoolTime.minute(now) && $0.id != featured?.id }
        let items = Array(store.entries.filter { !store.planner.done($0) }.prefix(3))
        Screen {
            let date = SchoolTime.format(now, "EEEE d. MMMM")
            Text(date.prefix(1).uppercased() + date.dropFirst()).font(.subheadline.weight(.medium))
                .foregroundStyle(.secondary)
                .accessibilityAddTraits(.isHeader)
            if let student = store.student, store.profile?.parent == true {
                Button {
                    store.accountOpen = true
                } label: {
                    Label(student.name, systemImage: "person.2.fill").font(.headline)
                }
            }
            Issue(area: .schedule)
            if store.fetching && store.lastSync == nil && !store.demoMode {
                ProgressView("Načítám rozvrh…").frame(maxWidth: .infinity, minHeight: 170)
            } else if store.issues[.schedule] == nil || !lessons.isEmpty {
                LessonHero(now: now, schedule: store.schedule)
            }
            if !upcoming.isEmpty {
                VStack(spacing: 0) {
                    SectionTitle("Ještě dnes", link: "Rozvrh") {
                        store.viewedDay = now
                        store.tab = .timetable
                    }
                    Rows {
                        ForEach(Array(upcoming.prefix(3).enumerated()), id: \.element.id) { index, lesson in
                            if index > 0 { RowDivider(inset: 64) }
                            NavigationLink {
                                LessonDetail(lesson: lesson)
                            } label: {
                                LessonRow(lesson: lesson, now: now, compact: true)
                            }
                            .buttonStyle(.plain)
                        }
                    }
                }
            }
            if store.schedule.current(now) == nil, store.schedule.next(now) == nil,
                let next = store.nextSchoolDay
            {
                Button {
                    store.viewedDay = next.date
                    store.tab = .timetable
                } label: {
                    AdaptiveRow {
                        VStack(alignment: .leading, spacing: 4) {
                            Text("Další výuka · " + SchoolTime.format(next.date, "EEEE d. M.")).font(
                                .footnote.weight(.medium)
                            ).foregroundStyle(.secondary)
                            Text(next.subject.name).font(.body.weight(.medium))
                        }.frame(maxWidth: .infinity, alignment: .leading)
                        Text(SchoolTime.clock(next.from)).font(.headline.monospacedDigit()).foregroundStyle(
                            Palette.brand)
                        Chevron()
                    }.rowSpacing()
                }.buttonStyle(.plain)
            }
            if !items.isEmpty || store.issues[.tasks] != nil {
                VStack(spacing: 0) {
                    SectionTitle("Úkoly a testy", link: "Vše") { store.tab = .tasks }
                    Issue(area: .tasks)
                    if !items.isEmpty {
                        Rows {
                            ForEach(Array(items.enumerated()), id: \.element.id) { index, item in
                                if index > 0 { RowDivider(inset: 36) }
                                TaskLine(item: item) { selected = item }
                            }
                        }
                    }
                }
            }
            if !store.recent.isEmpty || store.issues[.grades] != nil {
                VStack(spacing: 0) {
                    SectionTitle("Poslední známky", link: "Vše") { store.tab = .grades }
                    Issue(area: .grades)
                    Rows {
                        ForEach(Array(store.recent.prefix(3).enumerated()), id: \.offset) { index, entry in
                            if index > 0 { RowDivider(inset: 46) }
                            NavigationLink {
                                CourseDetail(course: entry.0)
                            } label: {
                                MarkLine(mark: entry.1, course: entry.0)
                            }.buttonStyle(.plain)
                        }
                    }
                }
            }
            Issue(area: .attendance)
            if let highest = store.attendance.first, let pct = highest.percentage,
                pct >= 0.8 * (highest.limit ?? store.planner.personalLimit)
            {
                Button {
                    store.tab = .attendance
                } label: {
                    AdaptiveRow {
                        Image(systemName: "chart.bar.fill").foregroundStyle(Palette.orange)
                        VStack(alignment: .leading, spacing: 4) {
                            Text(highest.subject.name).font(.headline)
                            Text(
                                "Absence " + decimal(pct, 1) + " % · "
                                    + (highest.limit == nil ? "vlastní hranice " : "školní limit ")
                                    + decimal(highest.limit ?? store.planner.personalLimit) + " %"
                            ).font(.subheadline)
                        }
                        Spacer()
                        Chevron()
                    }.rowSpacing()
                }.buttonStyle(.plain)
            }
        }.sheet(item: $selected) { item in NavigationStack { TaskDetail(item: item) } }
    }
}

struct LessonHero: View {
    let now: Date
    let schedule: Schedule
    var body: some View {
        let current = schedule.current(now)
        let minute = SchoolTime.minute(now)
        if let lesson = current ?? schedule.next(now) {
            NavigationLink {
                LessonDetail(lesson: lesson)
            } label: {
                VStack(alignment: .leading, spacing: 9) {
                    AdaptiveRow {
                        Text(lesson.subject.name)
                            .font(.largeTitle.weight(.semibold))
                            .fixedSize(horizontal: false, vertical: true)
                            .frame(maxWidth: .infinity, alignment: .leading)
                        Text(current != nil ? "Zbývá \(lesson.to-minute) min" : "Za \(lesson.from-minute) min")
                            .font(.subheadline.weight(.medium)).monospacedDigit().foregroundStyle(Palette.brand)
                            .fixedSize(horizontal: true, vertical: false)
                    }
                    let detail = [lesson.room, lesson.teacher].filter { !$0.isEmpty }.joined(separator: "  ·  ")
                    if !detail.isEmpty { Text(detail).font(.body).foregroundStyle(.secondary) }
                    if lesson.status != .normal {
                        Text(lesson.status.rawValue).font(.subheadline).foregroundStyle(Palette.orange)
                    }
                    if current != nil {
                        VStack(spacing: 8) {
                            GeometryReader { geo in
                                let progress =
                                    Double(minute - lesson.from) / Double(max(1, lesson.to - lesson.from))
                                ZStack(alignment: .leading) {
                                    Capsule().fill(Palette.stroke)
                                    Capsule().fill(Palette.brand).frame(
                                        width: max(3, geo.size.width * progress))
                                }
                            }.frame(height: 3).accessibilityHidden(true)
                            HStack {
                                Text(SchoolTime.clock(lesson.from))
                                Spacer()
                                Text(SchoolTime.clock(lesson.to))
                            }.font(.footnote.monospacedDigit()).foregroundStyle(.secondary)
                        }.padding(.top, 12)
                    } else {
                        Text(lesson.time).font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
                    }
                }
                .frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                .accessibilityElement(children: .combine)
            }.buttonStyle(.plain)
        } else {
            let done = schedule.on(now).contains { !$0.cancelled && $0.to <= minute }
            Text(done ? "Pro dnešek hotovo" : "Dnes je volno")
                .font(.largeTitle.weight(.semibold))
                .accessibilityAddTraits(.isHeader)
        }
    }
}
