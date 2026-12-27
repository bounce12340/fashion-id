// swift-tools-version: 6.0
import PackageDescription

/// Everything except the SwiftUI views: rules, storage, the try-on client and the state behind the screens.
/// It has no UIKit dependency, so `swift test` runs it in seconds on macOS and Linux.
let package = Package(
    name: "FashionIDCore",
    defaultLocalization: "en",
    platforms: [.iOS(.v17), .macOS(.v14)],
    products: [.library(name: "FashionIDCore", targets: ["FashionIDCore"])],
    targets: [
        .target(name: "FashionIDCore", resources: [.process("Resources")]),
        .testTarget(name: "FashionIDCoreTests", dependencies: ["FashionIDCore"]),
    ]
)
