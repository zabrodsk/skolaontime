import Foundation

struct Demo: Sendable {
    let now: Date
    let profile: Profile
    let terms: [Term]
    let courses: [Course]
    let week: Schedule
    let tasks: [Assignment]
    let attendance: [Attendance]
    let messages: [Letter]

    init(data: Data) throws {
        guard let raw = try JSONSerialization.jsonObject(with: data) as? [String: Any],
            let stamp = raw["now"] as? String, let date = SchoolTime.date(stamp)
        else { throw SchoolError.incomplete }
        func section(_ key: String) throws -> Data {
            guard let item = raw[key] else { throw SchoolError.incomplete }
            return try JSONSerialization.data(withJSONObject: item)
        }
        now = date
        profile = try SchoolData.profile(section("profile"))
        terms = try SchoolData.terms(section("terms"))
        courses = try SchoolData.courses(section("grades"))
        week = try SchoolData.schedule(section("schedule"))
        tasks = try SchoolData.homework(section("tasks"))
        attendance = try SchoolData.attendance(section("attendance"))
        messages = try SchoolData.messages(section("messages"))
    }
}
