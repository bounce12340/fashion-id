import Foundation
import Testing
@testable import FashionIDCore

/// The app's client against the real proxy code (`server/node.mjs`) over HTTP, with only the AI provider faked.
/// Both sides have tests with a stand-in for the other; only these notice when a field name or an error code no longer
/// matches. They need Node 20 or later and cost nothing.
struct ProxyContractTests {
    private static let photo = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ=="

    private func submission(
        _ garment: String = photo, model: String = photo, category: GarmentCategory = .tops
    ) -> TryOnClient.Submission {
        .init(requestId: UUID().uuidString, modelImage: model, garmentImage: garment, category: category)
    }

    @Test func createsAPictureAndPaysOncePerRequestID() async throws {
        let proxy = try await RealProxy()
        for category in GarmentCategory.allCases {
            let submission = submission(category: category)
            let id = try await proxy.client.submit(submission)
            #expect(try await proxy.client.submit(submission) == id)
            #expect(try await proxy.client.findSubmission(submission.requestId) == id)
            #expect(try await proxy.client.waitForResult(id, checkNow: true).scheme == "https")
        }
        // The proxy lets the provider guess ("auto") when it does not know the category.
        #expect(!proxy.output.contains("(auto)"))
        #expect(proxy.output.components(separatedBy: " started").count - 1 == GarmentCategory.allCases.count)
    }

    @Test func understandsEveryErrorOfAnAttempt() async throws {
        let proxy = try await RealProxy()
        let cases: [(TryOnClient.Submission, TryOnError.Code)] = [
            (submission(model: "data:image/jpeg;base64,aGVsbG8gd29ybGQh"), .invalidImage),
            (submission(model: Self.photo + String(repeating: "A", count: 15 * 1024 * 1024)), .imageTooLarge),
            (submission("https://shop.example/no-such-page"), .noProductImage),
            (submission("https://shop.example/busy.jpg"), .busy),
            (submission("https://shop.example/no-credits.jpg"), .server),
            (submission("https://shop.example/bad-key.jpg"), .server),
        ]
        for (submission, code) in cases {
            #expect(await tryOnError { try await proxy.client.submit(submission) } == code)
            // Clearly refused, so the app may say that nothing was started.
            #expect(try await proxy.client.findSubmission(submission.requestId) == nil)
        }
    }

    @Test func findsThePictureOfAProductPageAndReportsAFailedGeneration() async throws {
        let proxy = try await RealProxy()
        let id = try await proxy.client.submit(submission("https://shop.example/product"))
        #expect(await tryOnError { try await proxy.client.waitForResult(id, checkNow: true) } == .failed)
    }

    @Test(arguments: [
        ("RATE_LIMIT_PER_MINUTE", TryOnError.Code.rateLimited), ("PER_IP_DAILY_LIMIT", .dailyLimit), ("DAILY_LIMIT", .dailyLimit),
    ])
    func understandsEveryLimit(variable: String, code: TryOnError.Code) async throws {
        let proxy = try await RealProxy([variable: "1"])
        var codes: [TryOnError.Code?] = []
        // Three attempts: the per-minute count starts again if a new minute begins in between.
        for _ in 0..<3 { codes.append(await tryOnError { try await proxy.client.submit(submission()) }) }
        #expect(codes.first == .some(nil))
        #expect(codes.contains(code))
        #expect(codes.allSatisfy { $0 == nil || $0 == code })
    }

    @Test func saysWhenTheProxyHasNoKey() async throws {
        let proxy = try await RealProxy(["FASHN_API_KEY": ""])
        #expect(await tryOnError { try await proxy.client.submit(submission()) } == .server)
    }

    @Test func acceptsEveryKindOfReport() async throws {
        let proxy = try await RealProxy()
        for reason in ReportReason.allCases {
            try await proxy.client.report(TryOnReport(id: "job-1", reason: reason, comment: ""))
        }
        try await proxy.client.report(TryOnReport(id: "job-1", reason: .other, comment: String(repeating: "衣", count: 600)))
    }
}

/// A running copy of `server/node.mjs` for one test.
private final class RealProxy {
    private struct DidNotStart: Error { let output: String }

    let client: TryOnClient
    private let process = Process()
    private let log = FileManager.default.temporaryDirectory.appending(path: "fid-proxy-\(UUID().uuidString).log")

    /// What the proxy printed so far.
    var output: String { (try? String(contentsOf: log, encoding: .utf8)) ?? "" }

    init(_ environment: [String: String] = [:]) async throws {
        var root = URL(filePath: #filePath)
        for _ in 0..<5 { root.deleteLastPathComponent() }
        let port = Int.random(in: 20_000..<32_000)
        var timing = TryOnClient.Timing()
        timing.pollInterval = .milliseconds(20)
        client = TryOnClient(proxy: URL(string: "http://127.0.0.1:\(port)")!, transport: URLSessionTransport(), timing: timing)

        process.executableURL = URL(filePath: "/usr/bin/env")
        process.arguments = [
            "node", "--import", root.appending(path: "ios-native/scripts/fake-fashn.mjs").path, root.appending(path: "server/node.mjs").path,
        ]
        process.environment = ProcessInfo.processInfo.environment
            .merging(["FASHN_API_KEY": "test", "RATE_LIMIT_PER_MINUTE": "100", "PORT": "\(port)"]) { $1 }
            .merging(environment) { $1 }
        try Data().write(to: log)
        let file = try FileHandle(forWritingTo: log)
        process.standardOutput = file
        process.standardError = file
        try process.run()

        for _ in 0..<300 where process.isRunning && !output.contains("listening") { try await Task.sleep(for: .milliseconds(100)) }
        guard process.isRunning, output.contains("listening") else { throw DidNotStart(output: output) }
    }

    deinit {
        if process.isRunning { process.terminate() }
        try? FileManager.default.removeItem(at: log)
    }
}
