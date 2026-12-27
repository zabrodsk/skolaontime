import SwiftUI
import UIKit

@main
struct LayoutCheckApp: App {
    var body: some Scene {
        WindowGroup {
            Text("SkolaOnTime · UI test").task {
                do { try await runChecks() } catch {
                    print("Layout check failed", error)
                    exit(1)
                }
                exit(0)
            }
        }
    }

    @MainActor private func runChecks() async throws {
        guard
            let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: {
                $0.windows.first?.rootViewController != nil
            }),
            let parent = scene.windows.first?.rootViewController
        else { throw SchoolError.incomplete }
        let store = SchoolStore()
        try store.showDemo()
        let original = store.entries.count
        let submitted = store.entries.first(where: { $0.closed })!
        store.toggle(submitted)
        precondition(store.planner.done(submitted) && !store.planner.checked.contains(submitted.id))
        let first = store.entries.first(where: { !store.planner.done($0) })!
        store.toggle(first)
        precondition(store.planner.done(first))
        store.toggle(first)
        let mine = Assignment(
            id: "local-test", subject: .personal, title: "Test", detail: "", due: store.now, kind: .personal)
        store.save(mine)
        precondition(store.entries.count == original + 1)
        store.remove(mine)
        precondition(store.entries.count == original)
        precondition(store.demoMode && !store.watching)
        let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        let base = root.appendingPathComponent("captures")
        try FileManager.default.createDirectory(at: base, withIntermediateDirectories: true)
        let math = store.courses.first { $0.subject.abbr == "M" }!
        let lesson = ClassDisplay(
            subject: "Angličtina", room: "A 308", start: Date().addingTimeInterval(472),
            from: Date().addingTimeInterval(-128), clock: "10:50")
        let tests: [(String, AnyView)] = [
            ("root", AnyView(Root())),
            ("today", AnyView(TodayScreen().navigationTitle("Dnes"))),
            ("timetable", AnyView(TimetableScreen().navigationTitle("Rozvrh"))),
            ("grades", AnyView(GradesScreen().navigationTitle("Známky"))),
            ("homework", AnyView(TasksScreen().navigationTitle("Úkoly"))),
            ("absence", AnyView(AttendanceScreen().navigationTitle("Absence"))),
            ("projection", AnyView(GradeSimulator(course: math))),
            ("course", AnyView(CourseDetail(course: math))),
            ("login", AnyView(LoginPage())),
            ("agent", AnyView(AgentPage())),
            ("mail", AnyView(MailPage())),
            ("homework-detail", AnyView(TaskDetail(item: store.homework[0]))),
            ("schedule-detail", AnyView(LessonDetail(lesson: store.schedule.current(store.now)!))),
            ("absence-detail", AnyView(AttendanceDetail(item: store.attendance[0]))),
            ("after-school", AnyView(TodayScreen().navigationTitle("Dnes"))),
            ("account", AnyView(AccountPage())),
            ("setup", AnyView(AgentPage())),
            ("bell", AnyView(BellSettings())),
            ("live", AnyView(NextClassCard(lesson: lesson, stale: false))),
            ("live-past", AnyView(NextClassCard(lesson: lesson, stale: true))),
            ("signed-in", AnyView(Root())),
        ]
        for (name, component) in tests {
            if name == "after-school" { store.now = SchoolTime.date("2026-10-14T16:30:00")! }
            if name == "account" { store.demo = nil }
            for (width, style, scale) in [
                (390, UIUserInterfaceStyle.light, DynamicTypeSize.large), (336, .dark, .large),
                (390, .light, .accessibility2),
            ] {
                let wrapped =
                    (name == "root" || name == "signed-in") ? component : AnyView(NavigationStack { component })
                let view =
                    wrapped
                    .environment(store)
                    .environment(\.locale, SchoolTime.locale)
                    .environment(\.calendar, SchoolTime.calendar)
                    .environment(\.timeZone, SchoolTime.zone)
                    .environment(\.dynamicTypeSize, scale)
                    .environment(\.horizontalSizeClass, .compact)
                    .tint(Palette.brand)
                let controller = UIHostingController(
                    rootView: view.environment(\.colorScheme, style == .light ? .light : .dark))
                parent.addChild(controller)
                parent.view.addSubview(controller.view)
                controller.didMove(toParent: parent)
                controller.traitOverrides.horizontalSizeClass = .compact
                controller.overrideUserInterfaceStyle = style
                let size = CGSize(width: width, height: 840)
                controller.view.frame = CGRect(origin: .zero, size: size)
                controller.view.setNeedsLayout()
                controller.view.layoutIfNeeded()

                try await Task.sleep(for: .milliseconds(160))
                controller.view.layoutIfNeeded()
                let format = UIGraphicsImageRendererFormat()
                format.scale = 1
                let image = UIGraphicsImageRenderer(size: size, format: format).image { ctx in
                    _ = controller.view.drawHierarchy(in: controller.view.bounds, afterScreenUpdates: true)
                }
                let filename = name + "-" + String(width) + (scale.isAccessibilitySize ? "-a" : "") + ".png"
                guard let png = image.pngData(), png.count > (name.hasPrefix("live") ? 4000 : 9000) else {
                    print("No view content", filename)
                    throw SchoolError.incomplete
                }
                try png.write(to: base.appendingPathComponent(filename))
                controller.willMove(toParent: nil)
                controller.view.removeFromSuperview()
                controller.removeFromParent()
            }
        }
        print("Layouts checked:", tests.count * 3)
    }
}
