import Foundation

public enum Garment: Equatable, Sendable {
    /// JPEG data.
    case photo(Data)
    case link(URL)

    /// What the proxy expects.
    var payload: String {
        switch self {
        case .photo(let jpeg): "data:image/jpeg;base64," + jpeg.base64EncodedString()
        case .link(let url): url.absoluteString
        }
    }

    var shopURL: URL? {
        if case .link(let url) = self { WebLink.shopURL(for: url) } else { nil }
    }
}

public struct TryOnOutcome: Equatable, Sendable {
    public enum Image: Equatable, Sendable {
        case saved(TryOnHistoryEntry)
        /// Shown from the provider's URL only: it is not in the history and expires there.
        case remote(URL)
    }

    /// Job ID; pass it to `report`.
    public let id: String
    public let image: Image
    /// Product page to offer as "shop" link.
    public let shopURL: URL?

    init(id: String, image: Image, shopURL: URL?) {
        self.id = id
        self.image = image
        self.shopURL = shopURL
    }

    /// A result from the history.
    public init(_ entry: TryOnHistoryEntry) {
        self.init(id: entry.id, image: .saved(entry), shopURL: entry.shopURL)
    }
}

/// One try-on from the photos to the saved result, including continuing after an app restart.
/// It keeps running when the screen goes away.
actor TryOnSession {
    private let client: TryOnClient
    private let store: LocalStore
    private var active: (id: UUID, task: Task<TryOnOutcome?, any Error>)?

    init(client: TryOnClient, store: LocalStore) {
        self.client = client
        self.store = store
    }

    /// Starts a try-on. While one is already running, returns that one instead of paying for a second.
    func run(modelPhoto: Data, garment: Garment, category: GarmentCategory) async throws -> TryOnOutcome {
        while let active {
            // A resume that finds nothing ends with nil; only then does this call start its own try-on.
            if let outcome = try await active.task.value { return outcome }
        }
        let task = start { [client] in
            guard client.isConfigured else { throw TryOnError(.notConfigured) }
            let submission = TryOnClient.Submission(
                requestId: UUID().uuidString.lowercased(),
                modelImage: Garment.photo(modelPhoto).payload,
                garmentImage: garment.payload,
                category: category
            )
            return try await self.submit(submission, shopURL: garment.shopURL)
        }
        guard let outcome = try await task.value else { throw TryOnError(.server) }
        return outcome
    }

    /// Continues a job from before the app was closed or lost its connection. Nil = nothing to continue.
    func resume() async throws -> TryOnOutcome? {
        if let active { return try await active.task.value }
        return try await start { [client, store] in
            guard client.isConfigured, var job = try await store.loadPending() else { return nil }
            if job.jobID == nil {
                guard let id = try await client.findSubmission(job.requestID) else {
                    try await store.clearPending()
                    return nil
                }
                job.jobID = id
                try await self.remember(job)
            }
            return try await self.finish(job, checkNow: true)
        }.value
    }

    /// Stops the running try-on (it fails with `.cancelled`) and forgets its job.
    func cancel() async throws {
        active?.task.cancel()
        // Wait until it has stopped, so it cannot write anything after this returns.
        _ = await active?.task.result
        if active == nil { try await store.clearPending() }
    }

    // MARK: - Steps

    /// Registers the work before the first suspension, so a second tap already sees it.
    private func start(_ work: @escaping @Sendable () async throws -> TryOnOutcome?) -> Task<TryOnOutcome?, any Error> {
        let id = UUID()
        let task = Task {
            defer { if active?.id == id { active = nil } }
            return try await work()
        }
        active = (id, task)
        return task
    }

    private func submit(_ submission: TryOnClient.Submission, shopURL: URL?) async throws -> TryOnOutcome {
        // Before sending: if the app or the connection dies during the submit, the paid job can still be found.
        var job = PendingTryOn(requestID: submission.requestId, jobID: nil, startedAt: Date(), shopURL: shopURL)
        try await remember(job)
        do {
            do {
                job.jobID = try await client.submit(submission)
            } catch let error as TryOnError where error.code == .unconfirmed {
                job.jobID = try await client.findSubmission(submission.requestId)
            }
            // The server never got it, so nothing was paid and trying again is safe.
            if job.jobID == nil { throw TryOnError(.network) }
        } catch {
            // Any other failure means that no job exists.
            if (error as? TryOnError)?.code != .unconfirmed { try? await store.clearPending() }
            throw error
        }
        try await remember(job)
        return try await finish(job, checkNow: false)
    }

    private func finish(_ job: PendingTryOn, checkNow: Bool) async throws -> TryOnOutcome {
        guard let id = job.jobID else { throw TryOnError(.unconfirmed) }
        let url: URL
        do {
            url = try await client.waitForResult(id, checkNow: checkNow)
        } catch let error as TryOnError {
            // After a transient error or a timeout the job may still finish, so it is worth asking again later.
            if !error.isTransient, error.code != .timeout { try? await store.clearPending() }
            throw error
        }

        let image: TryOnOutcome.Image
        do {
            let data = try await client.download(url)
            try Self.checkCancelled()
            image = .saved(try await store.addToHistory(
                id: id, image: data, fileExtension: url.pathExtension.isEmpty ? "png" : url.pathExtension.lowercased(),
                createdAt: Date(), shopURL: job.shopURL
            ))
        } catch {
            try Self.checkCancelled()
            image = .remote(url)
        }
        // Only now: if the app is killed during the download, the job can still be picked up again.
        try? await store.clearPending()
        return TryOnOutcome(id: id, image: image, shopURL: job.shopURL)
    }

    /// Best effort: not being able to resume later is no reason to give up on a try-on.
    private func remember(_ job: PendingTryOn) async throws {
        try? await store.savePending(job)
        try Self.checkCancelled()
    }

    private static func checkCancelled() throws {
        if Task.isCancelled { throw TryOnError(.cancelled) }
    }
}
