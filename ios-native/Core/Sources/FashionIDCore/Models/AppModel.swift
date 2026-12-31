import Foundation
import Observation

/// State shared by all screens: the profile, the language and the try-on in progress.
@MainActor @Observable
public final class AppModel {
    public enum Status: Equatable, Sendable {
        case loading
        /// Nil = no profile yet.
        case loaded(Profile?)
        /// A profile may exist but could not be read. Not the same as "no profile".
        case failed
    }

    public enum CreationError: Error { case profileExists }

    public private(set) var status = Status.loading
    /// The new ID is shown once before the main screens appear.
    public private(set) var isShowingNewProfile = false
    public private(set) var strings: Strings

    public let config: AppConfig
    public let store: LocalStore
    public let tryOn: TryOnModel
    private let defaults: UserDefaults
    private var isCreating = false

    public convenience init(config: AppConfig, store: LocalStore = .standard()) {
        self.init(
            config: config, store: store, defaults: .standard,
            client: TryOnClient(proxy: config.tryOnProxy, transport: URLSessionTransport())
        )
    }

    init(config: AppConfig, store: LocalStore, defaults: UserDefaults, client: TryOnClient) {
        self.config = config
        self.store = store
        self.defaults = defaults
        tryOn = TryOnModel(client: client, store: store)
        strings = Strings(.preferred(from: defaults.stringArray(forKey: Self.languagesKey) ?? Locale.preferredLanguages))
    }

    public var profile: Profile? {
        if case .loaded(let profile) = status { profile } else { nil }
    }

    // MARK: Language

    /// The system's own per-app language setting. Using it instead of a separate one keeps the app, the system
    /// prompts and "Settings > Fashion ID > Language" in agreement.
    private static let languagesKey = "AppleLanguages"

    public func setLanguage(_ language: AppLanguage) {
        strings = Strings(language)
        defaults.set([language.rawValue], forKey: Self.languagesKey)
    }

    // MARK: Profile

    public func load() async {
        status = .loading
        do { status = .loaded(try await store.loadProfile()) } catch { status = .failed }
    }

    /// Onboarding only. Never replaces an existing profile.
    /// - Parameter photos: JPEG data.
    public func createProfile(_ draft: ProfileDraft, photos: [PhotoSlot: Data]) async throws {
        guard !isCreating else { return }
        isCreating = true
        defer { isCreating = false }

        // Storage decides, not the state in memory: it also covers a profile that failed to load.
        guard try await store.loadProfile() == nil else { throw CreationError.profileExists }
        var profile = Profile(fashionID: FashionID.generate(), details: draft, photos: [:])
        do {
            for (slot, jpeg) in photos { profile.photos[slot] = try await store.addPhoto(jpeg, slot: slot) }
            try await store.saveProfile(profile)
        } catch {
            // Nothing refers to these copies yet; a retry makes new ones.
            for name in profile.photos.values { await store.deletePhoto(name) }
            throw error
        }
        isShowingNewProfile = true
        status = .loaded(profile)
    }

    public func finishOnboarding() { isShowingNewProfile = false }

    /// The Fashion ID and the photos stay the same.
    public func updateProfile(_ draft: ProfileDraft) async throws {
        guard var profile else { return }
        profile.details = draft
        try await store.saveProfile(profile)
        status = .loaded(profile)
    }

    /// Replaces or removes (nil) one photo and cleans up the old file.
    public func setPhoto(_ jpeg: Data?, for slot: PhotoSlot) async throws {
        guard var profile else { return }
        let old = profile.photos[slot]
        let new: String? = if let jpeg { try await store.addPhoto(jpeg, slot: slot) } else { nil }
        profile.photos[slot] = new
        do {
            try await store.saveProfile(profile)
        } catch {
            if let new { await store.deletePhoto(new) }
            throw error
        }
        status = .loaded(profile)
        if let old { await store.deletePhoto(old) }
    }

    public func photoURL(_ slot: PhotoSlot) -> URL? { profile?.photos[slot].map(store.photoURL) }

    /// Deletes all personal data on this device. Also works after `.failed`, to start over.
    public func deleteAccount() async throws {
        // A try-on that finishes later would otherwise write a picture of the user back to the device.
        try await tryOn.cancel()
        try await store.deleteEverything()
        tryOn.reset()
        status = .loaded(nil)
    }
}
