import Foundation
import Observation

/// State of the try-on screen. It lives as long as the app, so switching tabs neither loses the input nor stops a
/// running try-on.
@MainActor @Observable
public final class TryOnModel {
    public enum Phase: Sendable { case idle, generating, resuming }
    /// Something is missing before a try-on can start.
    public enum MissingInput: Sendable { case modelPhoto, garment, validLink }

    /// JPEG picked for this try-on only; otherwise the front photo of the profile is used.
    public var pickedModelPhoto: Data?
    public var link = "" { didSet { if !link.isEmpty { garmentPhoto = nil } } }
    public var garmentPhoto: Data? { didSet { if garmentPhoto != nil { link = "" } } }
    public var category = GarmentCategory.tops

    public private(set) var phase = Phase.idle
    public private(set) var error: TryOnError.Code?
    /// An already paid job is still waiting to be continued or discarded.
    public private(set) var hasUnfinished = false
    public private(set) var result: TryOnOutcome?
    public var missingInput: MissingInput?
    public var asksForConsent = false

    public let isConfigured: Bool
    private let client: TryOnClient
    private let session: TryOnSession
    private let store: LocalStore
    private var profilePhoto: String?
    private var isStarting = false

    init(client: TryOnClient, store: LocalStore) {
        self.client = client
        self.store = store
        isConfigured = client.isConfigured
        session = TryOnSession(client: client, store: store)
    }

    public var isLocked: Bool { phase != .idle || !isConfigured }

    /// - Parameter profilePhoto: File name of the profile's front photo.
    public func generate(profilePhoto: String?) async {
        self.profilePhoto = profilePhoto
        guard pickedModelPhoto != nil || profilePhoto != nil else { missingInput = .modelPhoto; return }
        guard garmentPhoto != nil || !link.isBlank else { missingInput = .garment; return }
        guard garmentPhoto != nil || WebLink.https(link) != nil else { missingInput = .validLink; return }
        await startOnce {
            // A new job would replace the unfinished one, which has already been paid for.
            if await hasPendingJob() { hasUnfinished = true; return }
            // Body photos are about to leave the device: require explicit, stored consent first.
            guard (try? await store.hasConsent()) == true else { asksForConsent = true; return }
            await run()
        }
    }

    /// Returns false when the consent could not be stored; nothing is sent then.
    public func acceptConsent() async -> Bool {
        do { try await store.grantConsent() } catch { return false }
        asksForConsent = false
        await startOnce(run)
        return true
    }

    /// Continues a job left over from an earlier run. Call it at launch and whenever the app becomes active.
    public func resume() async {
        guard isConfigured, phase == .idle else { return }
        guard await hasPendingJob() else { hasUnfinished = false; return }
        await follow(.resuming) { try await self.session.resume() }
    }

    /// Stops the running try-on, or discards the unfinished one.
    public func cancel() async throws {
        try await session.cancel()
        hasUnfinished = false
        error = nil
    }

    public func startOver() {
        result = nil
        link = ""
        garmentPhoto = nil
    }

    /// The result is shown from its history file, which the user can delete on the history screen.
    public func dropDeletedResult() async {
        // An unreadable list does not mean that the picture is gone.
        guard case .saved(let entry) = result?.image, let history = try? await store.history() else { return }
        if !history.contains(where: { $0.id == entry.id }), result?.id == entry.id { result = nil }
    }

    public func report(_ report: TryOnReport) async throws { try await client.report(report) }

    /// Picture data of a result, for display, saving and sharing.
    public func imageData(of image: TryOnOutcome.Image) async throws -> Data {
        switch image {
        case .saved(let entry): try Data(contentsOf: store.historyImageURL(entry))
        case .remote(let url): try await client.download(url)
        }
    }

    /// After the account was deleted, nothing of the user may stay on screen.
    func reset() {
        startOver()
        pickedModelPhoto = nil
        category = .tops
        error = nil
        hasUnfinished = false
    }

    // MARK: - Running

    private func run() async {
        let garment: Garment
        if let garmentPhoto {
            garment = .photo(garmentPhoto)
        } else if let url = WebLink.https(link) {
            garment = .link(url)
        } else {
            return
        }
        await follow(.generating) { [pickedModelPhoto, profilePhoto, category, store, session] in
            let photo: Data
            if let pickedModelPhoto {
                photo = pickedModelPhoto
            } else if let profilePhoto, let stored = try? await store.readPhoto(profilePhoto) {
                photo = stored
            } else {
                throw TryOnError(.invalidImage)
            }
            return try await session.run(modelPhoto: photo, garment: garment, category: category)
        }
    }

    /// One start attempt at a time, including the checks before it.
    private func startOnce(_ work: () async -> Void) async {
        guard !isStarting, phase == .idle else { return }
        isStarting = true
        defer { isStarting = false }
        await work()
    }

    private func follow(_ kind: Phase, _ work: () async throws -> TryOnOutcome?) async {
        guard phase == .idle else { return }
        phase = kind
        error = nil
        hasUnfinished = false
        defer { phase = .idle }
        do {
            if let outcome = try await work() { result = outcome }
        } catch {
            let code = (error as? TryOnError)?.code ?? .server
            guard code != .cancelled else { return }
            self.error = code
            hasUnfinished = await hasPendingJob()
        }
    }

    private func hasPendingJob() async -> Bool { ((try? await store.loadPending()) ?? nil) != nil }
}
