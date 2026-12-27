// swift-tools-version: 6.0
import PackageDescription

let package = Package(
    name: "SchoolCore",
    platforms: [.macOS(.v14), .iOS(.v18)],
    products: [.library(name: "SchoolCore", targets: ["SchoolCore"])],
    targets: [
        .target(name: "SchoolCore", path: "SchoolCore"),
        .testTarget(name: "SchoolCoreTests", dependencies: ["SchoolCore"], path: "Tests")
    ]
)
