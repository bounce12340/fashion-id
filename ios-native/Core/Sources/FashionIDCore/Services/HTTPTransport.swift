import Foundation
#if canImport(FoundationNetworking)
import FoundationNetworking
#endif

/// The one way the app talks to the network. Tests replace it.
public protocol HTTPTransport: Sendable {
    func send(_ request: URLRequest) async throws -> (body: Data, status: Int)
}

public struct URLSessionTransport: HTTPTransport {
    private let session: URLSession

    public init() {
        // Nothing about a try-on should be kept outside the app's own folder: no cookies, no disk cache.
        session = URLSession(configuration: .ephemeral)
    }

    public func send(_ request: URLRequest) async throws -> (body: Data, status: Int) {
        let (data, response) = try await session.data(for: request)
        guard let http = response as? HTTPURLResponse else { throw URLError(.badServerResponse) }
        return (data, http.statusCode)
    }
}

/// Runs `work`, but not longer than `limit`. Rejects with a transient `.timeout`, and with `.cancelled` when the
/// surrounding task is cancelled. `work` must react to cancellation, as URLSession and `Task.sleep` do.
func withTimeout<T: Sendable>(_ limit: Duration, _ work: @escaping @Sendable () async throws -> T) async throws -> T {
    do {
        return try await withThrowingTaskGroup(of: T.self) { group in
            group.addTask(operation: work)
            group.addTask {
                try await Task.sleep(for: limit)
                throw TryOnError(.timeout, transient: true)
            }
            defer { group.cancelAll() }
            guard let first = try await group.next() else { throw CancellationError() }
            return first
        }
    } catch {
        // URLSession reports a cancelled request as a network error.
        throw Task.isCancelled ? TryOnError(.cancelled) : error
    }
}
