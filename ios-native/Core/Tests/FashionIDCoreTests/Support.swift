import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif
@testable import FashionIDCore

/// Stands in for the proxy (and for the provider's file server) with the same routes and answers as `server/`.
/// The UI tests run the app against the real proxy code.
actor FakeProxy: HTTPTransport {
    enum Reply {
        case json(String, status: Int = 200)
        case offline
        /// Never answers.
        case silence
    }

    static let base = URL(string: "https://proxy.example.com")!
    static let output = "https://cdn.example.com/result.png"

    private(set) var requests: [URLRequest] = []
    /// Answers that replace the normal behaviour, per route, used up in order.
    private var scripted: [String: [Reply]] = [:]
    /// Called when a request arrives, before it is answered.
    private var hooks: [String: @Sendable () async -> Void] = [:]
    /// Job IDs by request ID: its size is the number of paid generations.
    private(set) var jobs: [String: String] = [:]
    var resultReply = Reply.json(#"{"status":"completed","output":["\#(FakeProxy.output)"]}"#)

    func script(_ route: String, _ replies: Reply...) { scripted[route, default: []] += replies }
    func onRequest(_ route: String, _ hook: @escaping @Sendable () async -> Void) { hooks[route] = hook }
    func setResult(_ reply: Reply) { resultReply = reply }
    func addJob(requestID: String, id: String) { jobs[requestID] = id }
    func count(_ route: String) -> Int { requests.filter { Self.route($0) == route }.count }
    func bodies(_ route: String) -> [[String: String]] {
        requests.filter { Self.route($0) == route }.compactMap { $0.httpBody }
            .compactMap { try? JSONDecoder().decode([String: String].self, from: $0) }
    }

    func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
        requests.append(request)
        let route = Self.route(request)
        await hooks[route]?()
        let next: Reply? = if scripted[route]?.isEmpty == false { scripted[route]?.removeFirst() } else { nil }
        // A request that got lost normally did not reach the server either.
        if case .offline = next, !paysDespiteLostAnswer { throw URLError(.networkConnectionLost) }
        let normal = answer(route, request)
        switch next ?? normal {
        case .json(let text, let status): return (Data(text.utf8), status)
        case .offline: throw URLError(.networkConnectionLost)
        case .silence:
            try await Task.sleep(for: .seconds(60))
            throw URLError(.timedOut)
        }
    }

    private func answer(_ route: String, _ request: URLRequest) -> Reply {
        let last = request.url!.lastPathComponent
        switch route {
        case "submit":
            let id = (try? JSONDecoder().decode([String: String].self, from: request.httpBody ?? Data()))?["requestId"] ?? ""
            if jobs[id] == nil { jobs[id] = "job-\(jobs.count + 1)" }
            return .json(#"{"id":"\#(jobs[id]!)"}"#, status: 202)
        case "find":
            guard let id = jobs[last] else { return .json(#"{"error":"unknown_submission"}"#, status: 404) }
            return .json(#"{"status":"accepted","id":"\#(id)"}"#)
        case "poll": return resultReply
        case "report": return .json(#"{"ok":true}"#, status: 202)
        case "download": return .json("PNG")
        default: return .json(#"{"error":"not_found"}"#, status: 404)
        }
    }

    private(set) var paysDespiteLostAnswer = false
    func setPaysDespiteLostAnswer() { paysDespiteLostAnswer = true }

    private static func route(_ request: URLRequest) -> String {
        guard request.url?.host() == base.host() else { return "download" }
        let path = request.url!.path
        if path == "/v1/tryon" { return "submit" }
        if path.hasPrefix("/v1/submissions/") { return "find" }
        if path.hasPrefix("/v1/tryon/") { return "poll" }
        return path == "/v1/reports" ? "report" : path
    }
}

/// A clock that only moves while the client sleeps.
final class FakeClock: @unchecked Sendable {
    private let lock = NSLock()
    private var elapsed: TimeInterval = 0
    /// Extra time that passes per pause, like a phone that fell asleep.
    var extraPerPause: TimeInterval = 0
    var date: Date { lock.withLock { Date(timeIntervalSince1970: elapsed) } }
    func sleep(_ duration: Duration) { lock.withLock { elapsed += TimeInterval(duration.components.seconds) + extraPerPause } }
}

func makeClient(_ proxy: FakeProxy, configured: Bool = true, clock: FakeClock = FakeClock()) -> TryOnClient {
    var timing = TryOnClient.Timing()
    timing.sleep = { duration in
        try Task.checkCancellation()
        clock.sleep(duration)
        await Task.yield()
    }
    timing.now = { clock.date }
    return TryOnClient(proxy: configured ? FakeProxy.base : nil, transport: proxy, timing: timing)
}

/// A store in its own temporary folder.
func makeStore() -> (store: LocalStore, folder: URL) {
    let folder = FileManager.default.temporaryDirectory.appending(path: "fid-\(UUID().uuidString)", directoryHint: .isDirectory)
    return (LocalStore(folder: folder), folder)
}

extension ProfileDraft {
    static func sample(
        bust: Double = 36, waist: Double = 28, hips: Double = 38, unit: LengthUnit = .inches
    ) -> ProfileDraft {
        ProfileDraft(
            firstName: "Ava", unit: unit, bust: bust, waist: waist, hips: hips, height: 65,
            bodyRatio: .equal, styleTags: [.casual, .bold]
        )
    }
}

/// The code of the `TryOnError` that `work` fails with, or nil if it succeeds.
func tryOnError(_ work: () async throws -> some Any) async -> TryOnError.Code? {
    do { _ = try await work(); return nil } catch { return (error as? TryOnError)?.code }
}
