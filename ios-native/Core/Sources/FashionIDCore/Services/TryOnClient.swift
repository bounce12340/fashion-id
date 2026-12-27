import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// Client for the try-on proxy (`server/`). It never talks to the AI provider directly and never sees an API key.
///
///     POST /v1/tryon              { requestId, modelImage, garmentImage, category } -> { id }
///     GET  /v1/submissions/{requestId}  -> { status: pending } | { status: accepted, id }, or 404 unknown_submission
///     GET  /v1/tryon/{id}         -> { status: pending } | { status: completed, output: [url] } | { status: failed }
///     POST /v1/reports            { id, reason, comment? } -> { ok: true }
struct TryOnClient: Sendable {
    struct Timing: Sendable {
        var pollInterval: Duration = .seconds(3)
        /// Total time for polling before giving up.
        var resultLimit: TimeInterval = 180
        /// The submit uploads the photos.
        var submitLimit: Duration = .seconds(60)
        /// Every other request.
        var requestLimit: Duration = .seconds(20)
        var downloadLimit: Duration = .seconds(60)
        var sleep: @Sendable (Duration) async throws -> Void = { try await Task.sleep(for: $0) }
        var now: @Sendable () -> Date = { Date() }
    }

    struct Submission: Encodable, Sendable {
        /// Random and unguessable: whoever knows it can look up the job. The proxy pays at most once for it.
        let requestId: String
        let modelImage: String
        /// An uploaded image, or the link of an image or a product page.
        let garmentImage: String
        let category: GarmentCategory
    }

    /// Consecutive transient failures (network, 5xx, 429) that polling tolerates.
    static let maxTransientFailures = 3
    static let maxSubmissionChecks = 5

    let proxy: URL?
    let transport: any HTTPTransport
    var timing = Timing()

    var isConfigured: Bool { proxy != nil }

    /// Starts a (paid) generation and returns its job ID. Never retried.
    /// Fails with `.unconfirmed` when no usable answer arrives, because the job may have been accepted anyway;
    /// `findSubmission` then tells.
    func submit(_ submission: Submission) async throws -> String {
        struct Answer: Decodable { let id: String? }
        do {
            let answer: Answer = try await request("v1/tryon", body: submission, limit: timing.submitLimit)
            guard let id = answer.id, !id.isEmpty else { throw TryOnError(.invalidResponse) }
            return id
        } catch let error as TryOnError where error.mayHaveBeenAccepted {
            throw TryOnError(.unconfirmed)
        }
    }

    /// What became of an unconfirmed submit: its job ID, or nil when the server never started it (nothing was
    /// paid). Fails with `.unconfirmed` while that cannot be determined.
    func findSubmission(_ requestID: String) async throws -> String? {
        struct Answer: Decodable { let status: String?; let id: String? }
        var unknownAnswers = 0
        for check in 0..<Self.maxSubmissionChecks {
            if check > 0 { try await pause() }
            do {
                let answer: Answer = try await request("v1/submissions/\(requestID)", limit: timing.requestLimit)
                unknownAnswers = 0
                if answer.status == "accepted", let id = answer.id, !id.isEmpty { return id }
            } catch let error as TryOnError where error.code != .cancelled {
                // Asked twice: the submit may still have been on its way when the connection broke.
                unknownAnswers = error.proxyError == "unknown_submission" ? unknownAnswers + 1 : 0
                if unknownAnswers == 2 { return nil }
            }
        }
        throw TryOnError(.unconfirmed)
    }

    /// Polls a job until it is done and returns the https URL of the generated image.
    /// `checkNow` skips the first pause (for a job that is probably finished already).
    func waitForResult(_ jobID: String, checkNow: Bool) async throws -> URL {
        struct Answer: Decodable { let status: String?; let output: [String]? }
        let deadline = timing.now().addingTimeInterval(timing.resultLimit)
        var failures = 0
        var pauseFirst = !checkNow

        while true {
            if pauseFirst { try await pause() }
            pauseFirst = true
            // Read before the check: the phone may have slept past the deadline while the job finished, so "too
            // late" only counts once a check made after the deadline still says "pending".
            let isLastCheck = timing.now() > deadline

            let answer: Answer
            do {
                answer = try await request("v1/tryon/\(jobID)", limit: timing.requestLimit)
            } catch let error as TryOnError where error.isTransient && failures < Self.maxTransientFailures {
                failures += 1
                continue
            }
            failures = 0

            switch answer.status {
            case "pending":
                if isLastCheck { throw TryOnError(.timeout) }
            case "completed":
                guard let url = answer.output?.first.flatMap(WebLink.https) else { throw TryOnError(.invalidResponse) }
                return url
            case "failed":
                throw TryOnError(.failed)
            default:
                throw TryOnError(.invalidResponse)
            }
        }
    }

    func download(_ url: URL) async throws -> Data {
        try await withTimeout(timing.downloadLimit) {
            let (body, status) = try await transport.send(URLRequest(url: url))
            guard status == 200, !body.isEmpty else { throw TryOnError(.server) }
            return body
        }
    }

    func report(_ report: TryOnReport) async throws {
        struct Answer: Decodable {}
        let _: Answer = try await request("v1/reports", body: report, limit: timing.requestLimit)
    }

    // MARK: - Requests

    private func pause() async throws {
        do { try await timing.sleep(timing.pollInterval) } catch { throw TryOnError(.cancelled) }
    }

    private func request<Answer: Decodable>(_ path: String, limit: Duration) async throws -> Answer {
        try await send(path, body: nil, limit: limit)
    }

    private func request<Answer: Decodable>(
        _ path: String, body: some Encodable, limit: Duration
    ) async throws -> Answer {
        try await send(path, body: JSONEncoder().encode(body), limit: limit)
    }

    private func send<Answer: Decodable>(_ path: String, body: Data?, limit: Duration) async throws -> Answer {
        guard let proxy else { throw TryOnError(.notConfigured) }
        var request = URLRequest(url: proxy.appending(path: path))
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        if let body {
            request.httpMethod = "POST"
            request.httpBody = body
            request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        }
        // The hard limit is below; this one only keeps URLSession from giving up earlier.
        request.timeoutInterval = TimeInterval(limit.components.seconds + 1)

        let (data, status) = try await withTimeout(limit) { [request] in
            do {
                return try await transport.send(request)
            } catch {
                throw TryOnError(.network, transient: true)
            }
        }
        guard (200..<300).contains(status) else {
            throw TryOnError(status: status, proxyError: try? JSONDecoder().decode(Failure.self, from: data).error)
        }
        do {
            return try JSONDecoder().decode(Answer.self, from: data)
        } catch {
            throw TryOnError(.invalidResponse)
        }
    }
}

private struct Failure: Decodable { let error: String }

private extension TryOnError {
    /// No answer, or an answer that did not come from the proxy itself: the request may have got through.
    var mayHaveBeenAccepted: Bool {
        switch code {
        case .network, .timeout, .invalidResponse: true
        case .server: isTransient && proxyError == nil
        default: false
        }
    }
}
