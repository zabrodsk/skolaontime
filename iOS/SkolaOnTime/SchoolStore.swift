import CryptoKit
import Foundation
import SwiftUI

enum SchoolTab: String, CaseIterable, Identifiable {
    case today = "Dnes"
    case timetable = "Rozvrh"
    case grades = "Známky"
    case tasks = "Úkoly"
    case attendance = "Absence"
    var id: String { rawValue }
    var symbol: String {
        switch self {
        case .today: "sun.max"
        case .timetable: "calendar"
        case .grades: "graduationcap"
        case .tasks: "checkmark.circle"
        case .attendance: "chart.bar"
        }
    }
}
enum Area: String, CaseIterable {
    case schedule = "Rozvrh"
    case grades = "Známky"
    case tasks = "Úkoly"
    case attendance = "Absence"
    case messages = "Zprávy"
}
@MainActor @Observable
final class SchoolStore {
    enum Phase { case starting, choosing, ready, reconnect }
    var phase: Phase = .starting
    var tab: SchoolTab = .today
    var signingIn = false
    var error: String?
    var plannerError: String?
    var profile: Profile?
    var student: Student?
    var demo: Demo?
    var demoMode: Bool { demo != nil }
    var now: Date = .now
    var viewedDay: Date = .now
    var periods: [Term] = []
    var term: Term = .current([], at: .now)
    var courses: [Course] = []
    var attendance: [Attendance] = []
    var homework: [Assignment] = []
    var messages: [Letter] = []
    var planner = Planner()
    var schedule = Schedule()
    var alternateWeek: Schedule?
    var nextWeek: Schedule?
    var nextSchoolDay: Lesson? { schedule.firstAfterToday(now) ?? nextWeek?.firstAfterToday(now) }
    var lastSync: Date?
    private var timetableCheck: Date?
    private var checkingTimetable = false
    var weekLoading = false
    var weekError: String?
    var fetching = false
    var loadingMail = false
    var issues: [Area: String] = [:]
    var mailLoaded = false
    var moreMail = false
    var currentPage = 0
    var taskPage = 1
    var moreTasks = false
    var loadingMore = false
    var accountOpen = false
    var mailOpen = false

    var alerts = AgentAlerts()
    var notices = PhoneUpdates()
    let bell = SchoolBell()
    var backgroundError: String?
    private var starting = false
    private var service = SchoolService()
    private var revision = UUID()
    private var weekRevision = UUID()
    private var selectedDate: Date { SchoolTime.monday(viewedDay) }
    var onCurrentWeek: Bool { selectedDate == SchoolTime.monday(now) }
    var visibleWeek: Schedule { onCurrentWeek ? schedule : (alternateWeek ?? Schedule()) }
    var recent: [(Course, Mark)] {
        courses.flatMap { c in c.marks.map { (c, $0) } }.sorted { $0.1.edited > $1.1.edited }
    }
    var entries: [Assignment] {
        let exams = (schedule.exams + (nextWeek?.exams ?? [])).filter {
            !($0.overdue(now) && !planner.done($0))
        }
        return (homework + planner.entries + exams).sorted { $0.order < $1.order }
    }
    var subjects: [Subject] {
        var seen = Set<String>()
        return (courses.map(\.subject) + schedule.lessons.map(\.subject) + homework.map(\.subject))
            .filter { seen.insert($0.id).inserted }.sorted {
                $0.name.localizedStandardCompare($1.name) == .orderedAscending
            }
    }
    var scope: String { Self.scope(profile?.id ?? "", student?.id ?? "") }
    static func scope(_ account: String, _ pupil: String) -> String {
        let raw = account + "/" + pupil
        return SHA256.hash(data: Data(raw.utf8)).map { String(format: "%02x", $0) }.joined()
    }
    func start() async {
        guard phase == .starting, !starting else { return }
        starting = true
        defer { starting = false }
        do {
            if let profile = try await service.restore() { await enter(profile) } else { try showDemo() }
        } catch {
            self.error = error.localizedDescription
            phase = .reconnect
        }
    }
    func showDemo() throws {
        guard let url = Bundle.main.url(forResource: "Demo", withExtension: "json") else {
            throw SchoolError.incomplete
        }
        let sample = try Demo(data: Data(contentsOf: url))
        clear()
        demo = sample
        now = sample.now
        viewedDay = now
        student = sample.profile.students[0]
        profile = sample.profile
        courses = sample.courses
        homework = sample.tasks
        attendance = sample.attendance
        messages = sample.messages
        schedule = sample.week
        periods = sample.terms
        term = .current(periods, at: now)
        mailLoaded = true
        phase = .ready
    }
    func signIn(name: String, password: String) async {
        guard !signingIn else { return }
        signingIn = true
        error = nil
        defer { signingIn = false }
        do {
            let profile = try await service.signIn(name, password)
            accountOpen = false
            await enter(profile)
        } catch { self.error = error.localizedDescription }
    }
    private func enter(_ profile: Profile) async {
        clear()
        self.profile = profile
        if profile.students.count == 1, let first = profile.students.first {
            await select(first)
        } else {
            phase = .choosing
        }
    }
    func select(_ picked: Student) async {
        guard let profile, profile.students.contains(picked) else { return }
        clear()
        self.profile = profile
        student = picked
        phase = .ready
        accountOpen = false
        alerts.activate(scope: scope)
        notices.activate(scope: scope)
        let owner = scope
        let locked = await service.lockedScope()
        guard scope == owner else { return }
        if let locked, locked != owner { try? await service.enableLockedChecks(scope: nil) }
        await bell.activate(owner, locked: locked == owner)
        guard scope == owner else { return }
        loadPlanner()
        await refresh(resetPeriod: true)
    }
    private func clear() {
        alerts.detach()
        notices.detach()
        backgroundError = nil
        revision = UUID()
        weekRevision = UUID()
        now = .now
        viewedDay = now
        tab = .today
        demo = nil
        profile = nil
        student = nil
        schedule = Schedule()
        alternateWeek = nil
        nextWeek = nil
        courses = []
        homework = []
        attendance = []
        messages = []
        periods = []
        planner = Planner()
        term = .current([], at: now)
        issues = [:]
        error = nil
        plannerError = nil
        lastSync = nil
        timetableCheck = nil
        checkingTimetable = false
        mailLoaded = false
        mailOpen = false
        loadingMail = false
        moreMail = false
        moreTasks = false
        loadingMore = false
        currentPage = 0
        taskPage = 1
        fetching = false
        weekError = nil
        weekLoading = false
    }
    func logout() async {
        accountOpen = false
        clear()
        RefreshPlan.cancel()
        await bell.reset()
        do {
            try await service.signOut()
            try alerts.remove()
            try notices.remove()
            try showDemo()
        } catch {
            self.error = error.localizedDescription
            phase = .reconnect
        }
    }
    func tick(resumed: Bool = false) async {
        guard !demoMode, phase == .ready else { return }
        let previous = now
        now = .now
        if !SchoolTime.same(previous, now) {
            viewedDay = now
            alternateWeek = nil
            if SchoolTime.monday(previous) != SchoolTime.monday(now) { nextWeek = nil }
            await refresh(resetPeriod: true)
        }
        await bell.tick(at: now, resumed: resumed)
    }
    func checkRoomSchedule() async {
        guard phase == .ready, !demoMode, bell.enabled, !fetching, !checkingTimetable,
            let id = student?.id, (360..<1200).contains(SchoolTime.minute(now)),
            now.timeIntervalSince(timetableCheck ?? .distantPast) >= 60
        else { return }
        let current = revision
        let stamp = now
        checkingTimetable = true
        timetableCheck = stamp
        defer { if revision == current { checkingTimetable = false } }
        do {
            let latest = try SchoolData.schedule(await service.read(.timetable(id, stamp)))
            guard !Task.isCancelled, revision == current, !fetching, timetableCheck == stamp else { return }
            schedule = latest
            issues[.schedule] = nil
            let moved = await bell.sync(current: latest, following: nil, at: stamp)
            guard current == revision, !Task.isCancelled, notices.enabled else { return }
            await notices.changed([.timetable: .timetable(latest, now: stamp)], reportedRoom: moved)
        } catch {
            if current == revision, error as? SchoolError == .ended { report(error, for: .schedule) }
        }
    }
    func refresh(resetPeriod: Bool = false) async {
        guard !demoMode, let student, !fetching else { return }
        fetching = true
        let current = revision
        let id = student.id
        defer { if current == revision { fetching = false } }
        if resetPeriod || periods.isEmpty {
            let list = (try? SchoolData.terms(await service.read(.periods(id)))) ?? []
            guard current == revision else { return }
            periods = list
            if resetPeriod || term.id.isEmpty { term = .current(list, at: now) }
        }
        let selected = term
        let stamp = now
        timetableCheck = stamp
        async let grades: Void = update(.grades, current) {
            let value = try SchoolData.courses(await self.service.read(.courses(id, selected)))
            return { self.courses = value }
        }
        async let calendar: Void = update(.schedule, current) {
            let result = try SchoolData.schedule(await self.service.read(.timetable(id, stamp)))
            return { self.schedule = result }
        }
        async let following: Schedule? = try? SchoolData.schedule(
            service.read(.timetable(id, SchoolTime.plus(7, stamp))))
        async let tasks: Void = update(.tasks, current) {
            let data = try await self.service.read(.tasks(id, 1))
            let items = try SchoolData.homework(data)
            let more = Self.count("homeworks", in: data) >= 50
            return {
                self.homework = items
                self.taskPage = 1
                self.moreTasks = more
            }
        }
        async let absence: Void = update(.attendance, current) {
            let values = try SchoolData.attendance(await self.service.read(.attendance(id, selected, stamp)))
            return { self.attendance = values }
        }
        await calendar
        let upcoming = await following
        guard current == revision else { return }
        nextWeek = upcoming
        let moved = await bell.sync(
            current: issues[.schedule] == nil ? schedule : nil, following: upcoming, at: stamp)
        _ = await (grades, tasks, absence)
        guard current == revision else { return }
        if [.grades, .schedule, .tasks, .attendance].contains(where: { issues[$0] == nil }) { lastSync = .now }
        if watching, !Task.isCancelled {
            let state = signals
            if alerts.hook != nil { alerts.changed(state) }
            if notices.enabled { await notices.changed(state, reportedRoom: moved) }
            guard current == revision else { return }
            if alerts.queued > 0, !Task.isCancelled { await alerts.deliver() }
        }
        if current == revision && !onCurrentWeek && !Task.isCancelled { await loadWeek() }
    }
    private func update(
        _ area: Area, _ stamp: UUID, _ read: @MainActor () async throws -> (@MainActor () -> Void)
    ) async {
        do {
            let apply = try await read()
            guard stamp == revision else { return }
            apply()
            issues[area] = nil
        } catch {
            guard stamp == revision else { return }
            report(error, for: area)
        }
    }
    private func report(_ e: Error, for area: Area) {
        issues[area] = e.localizedDescription
        if e as? SchoolError == .ended {
            clear()
            accountOpen = false
            error = e.localizedDescription
            phase = .reconnect
            Task { if phase == .reconnect { await bell.reset() } }
        }
    }
    func chooseTerm(_ selection: Term) async {
        guard !fetching, !demoMode, periods.contains(selection), selection != term else { return }
        term = selection
        courses = []
        attendance = []
        await refresh()
    }
    func loadWeek() async {
        weekRevision = UUID()
        let current = weekRevision
        weekError = nil
        alternateWeek = nil
        weekLoading = false
        guard !onCurrentWeek, let student else { return }
        if demoMode {
            weekError = "Ukázka obsahuje jeden týden výuky."
            return
        }
        if selectedDate == SchoolTime.plus(7, SchoolTime.monday(now)), let nextWeek {
            alternateWeek = nextWeek
            return
        }
        weekLoading = true
        defer { if current == weekRevision { weekLoading = false } }
        do {
            let data = try SchoolData.schedule(await service.read(.timetable(student.id, viewedDay)))
            if current == weekRevision {
                alternateWeek = data
                if selectedDate == SchoolTime.plus(7, SchoolTime.monday(now)) { nextWeek = data }
            }
        } catch {
            if current == weekRevision {
                if error as? SchoolError == .ended {
                    report(error, for: .schedule)
                } else {
                    weekError = error.localizedDescription
                }
            }
        }
    }
    private static func count(_ key: String, in data: Data) -> Int {
        let obj = try? JSONSerialization.jsonObject(with: data) as? [String: Any]
        return (obj?[key] as? [Any])?.count ?? 0
    }
    func nextTasks() async {
        guard !fetching, !loadingMore, moreTasks, let student, !demoMode else { return }
        loadingMore = true
        let current = revision
        let page = taskPage + 1
        defer { if current == revision { loadingMore = false } }
        do {
            let data = try await service.read(.tasks(student.id, page))
            let items = try SchoolData.homework(data)
            guard current == revision, !fetching else { return }
            let seen = Set(homework.map(\.id))
            let added = items.filter { !seen.contains($0.id) }
            homework += added
            taskPage = page
            moreTasks = !added.isEmpty && Self.count("homeworks", in: data) >= 50
            issues[.tasks] = nil
        } catch { if current == revision { report(error, for: .tasks) } }
    }
    func loadMail(more: Bool = false) async {
        guard !demoMode, !loadingMail else { return }
        let current = revision
        let page = more ? currentPage + 1 : 1
        loadingMail = true
        defer { if current == revision { loadingMail = false } }
        await update(.messages, current) {
            let list = try SchoolData.messages(await self.service.read(.messages(page)))
            return {
                let seen = Set(self.messages.map(\.id))
                let added = more ? list.filter { !seen.contains($0.id) } : list
                self.messages = more ? self.messages + added : added
                self.moreMail = list.count >= 50 && !added.isEmpty
                self.currentPage = page
                self.mailLoaded = true
            }
        }
    }
    func detail(_ message: Letter) async throws -> String {
        if !message.body.isEmpty || demoMode { return message.body }
        guard messages.contains(where: { $0.id == message.id }) else { throw SchoolError.incomplete }
        return try SchoolData.messageText(await service.read(.message(message.id)))
    }
    func toggle(_ item: Assignment) {
        guard !item.closed else { return }
        if planner.checked.contains(item.id) {
            planner.checked.remove(item.id)
        } else {
            planner.checked.insert(item.id)
        }
        savePlanner()
    }
    func save(_ item: Assignment) {
        guard item.kind == .personal else { return }
        planner.entries.removeAll { $0.id == item.id }
        planner.entries.append(item)
        savePlanner()
    }
    func remove(_ item: Assignment) {
        guard item.kind == .personal else { return }
        planner.entries.removeAll { $0.id == item.id }
        planner.checked.remove(item.id)
        savePlanner()
    }
    private func plannerFile() throws -> URL {
        var folder = try FileManager.default.url(
            for: .applicationSupportDirectory, in: .userDomainMask, appropriateFor: nil, create: true
        )
        .appendingPathComponent("SkolaOnTime", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        var values = URLResourceValues()
        values.isExcludedFromBackup = true
        try folder.setResourceValues(values)
        return folder.appendingPathComponent(scope + ".json")
    }
    func loadPlanner() {
        guard !demoMode else { return }
        do {
            let url = try plannerFile()
            if FileManager.default.fileExists(atPath: url.path) {
                planner = try JSONDecoder().decode(Planner.self, from: Data(contentsOf: url))
            }
        } catch { plannerError = "Uložené úkoly se nepodařilo načíst." }
    }
    func savePlanner() {
        guard !demoMode, student != nil else { return }
        do {
            try JSONEncoder().encode(planner).write(
                to: plannerFile(), options: [.atomic, .completeFileProtection])
            if alerts.hook != nil, let changes = signals[.planner] {
                alerts.changed([.planner: changes], sendNow: true)
            }
        } catch { plannerError = "Změnu se nepodařilo uložit do telefonu." }
    }
}

extension SchoolStore {
    func configureBell(_ option: BellOption, _ desired: Bool, for owner: String) async {
        guard !demoMode, scope == owner, bell.scope == owner, !fetching else { return }
        if option == .reassigned && !desired && bell.whileLocked {
            await allowLockedChecks(false, for: owner)
            guard !bell.whileLocked, scope == owner else { return }
        }
        await bell.configure(option, desired)
        guard scope == owner else { return }
        if bell.enabled {
            _ = await bell.sync(
                current: issues[.schedule] == nil ? schedule : nil, following: nextWeek, at: now)
        }
        requestRefresh()
    }
    func allowLockedChecks(_ enabled: Bool, for owner: String) async {
        guard scope == owner, owner == bell.scope, bell.on(.reassigned), !demoMode else { return }
        do {
            try await service.enableLockedChecks(scope: enabled ? owner : nil)
            if owner == scope {
                bell.whileLocked = enabled
                bell.error = nil
            }
        } catch { bell.error = error.localizedDescription }
    }
    func lockedRoomCheck() async {
        guard !Task.isCancelled, !fetching, let selected = bell.preferredScope,
            let account = try? await service.lockedProfile(for: selected),
            let student = account.students.first(where: { Self.scope(account.id, $0.id) == selected }),
            !Task.isCancelled, !UIApplication.shared.isProtectedDataAvailable
        else { return }
        let stamp = Date()
        await bell.activate(selected, locked: true)
        guard bell.on(.reassigned), !Task.isCancelled else { return }
        async let current = try? SchoolData.schedule(service.read(.timetable(student.id, stamp)))
        async let next = try? SchoolData.schedule(
            service.read(.timetable(student.id, SchoolTime.plus(7, stamp))))
        let weeks = await (current, next)
        guard bell.scope == selected, await service.lockedScope() == selected, !fetching, !Task.isCancelled
        else { return }
        _ = await bell.sync(current: weeks.0, following: weeks.1, at: stamp)
    }
}
