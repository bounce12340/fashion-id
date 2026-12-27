import Foundation

/// Everything the app keeps on the device: small JSON files plus two folders of pictures.
///
/// An actor, so changes that read, modify and write a list never overlap. Only file NAMES are stored, because
/// the absolute path of the app's folder changes between updates.
public actor LocalStore {
    enum Failure: Error { case unreadableProfile }

    /// Bump when the consent text changes materially; users are then asked again.
    static let consentVersion = 1

    private enum Record: String, CaseIterable {
        case consent, pending = "tryon-pending", history = "tryon-history", sizeCharts = "size-charts"
        /// Last, so that a failed account deletion can be repeated.
        case profile
        var fileName: String { rawValue + ".json" }
    }

    private let root: URL
    private nonisolated let photoFolder: URL
    private nonisolated let historyFolder: URL

    public init(folder: URL) {
        root = folder
        photoFolder = folder.appending(path: "profile-photos", directoryHint: .isDirectory)
        historyFolder = folder.appending(path: "tryon-results", directoryHint: .isDirectory)
    }

    public static func standard() -> LocalStore {
        let support = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return LocalStore(folder: support.appending(path: "FashionID", directoryHint: .isDirectory))
    }

    // MARK: Profile

    /// Nil only when no profile was ever saved. Unreadable data throws instead: treating it as "no profile" would
    /// send the user to onboarding and overwrite it.
    func loadProfile() throws -> Profile? {
        guard let data = try read(.profile) else { return nil }
        guard var profile = try? JSONDecoder().decode(Profile.self, from: data) else { throw Failure.unreadableProfile }
        // Forget photos whose file is gone.
        profile.photos = profile.photos.filter { FileManager.default.fileExists(atPath: photoURL($0.value).path) }
        return profile
    }

    func saveProfile(_ profile: Profile) throws { try write(profile, to: .profile) }

    /// Stores a picture and returns its file name. The old one stays until the profile no longer refers to it.
    func addPhoto(_ jpeg: Data, slot: PhotoSlot) throws -> String {
        let name = "\(slot.rawValue)-\(UUID().uuidString).jpg"
        try write(jpeg, to: photoFolder.appending(path: name))
        return name
    }

    nonisolated func photoURL(_ fileName: String) -> URL { photoFolder.appending(path: fileName) }

    func readPhoto(_ fileName: String) throws -> Data { try Data(contentsOf: photoURL(fileName)) }

    /// Best effort: a leftover file is removed with the account at the latest.
    func deletePhoto(_ fileName: String) { try? FileManager.default.removeItem(at: photoURL(fileName)) }

    /// Pictures go first. If that fails the profile is still there, so the user sees the error and can try again;
    /// the other way round, body photos could stay on the device with nothing left to delete them.
    func deleteEverything() throws {
        for url in [photoFolder, historyFolder] + Record.allCases.map(url) { try remove(url) }
    }

    // MARK: Try-on consent

    private struct Consent: Codable {
        let version: Int
        let acceptedAt: Date
    }

    public func hasConsent() throws -> Bool { decode(Consent.self, try read(.consent))?.version == Self.consentVersion }
    func grantConsent() throws { try write(Consent(version: Self.consentVersion, acceptedAt: Date()), to: .consent) }
    public func revokeConsent() throws { try remove(url(.consent)) }

    // MARK: Unfinished try-on

    func loadPending(now: Date = Date()) throws -> PendingTryOn? {
        guard let pending = decode(PendingTryOn.self, try read(.pending)), !pending.isExpired(at: now) else { return nil }
        return pending
    }

    func savePending(_ pending: PendingTryOn) throws { try write(pending, to: .pending) }
    func clearPending() throws { try remove(url(.pending)) }

    // MARK: Try-on history

    /// Newest first. Entries whose picture is gone are left out.
    public func history() throws -> [TryOnHistoryEntry] {
        (decode(LossyArray<TryOnHistoryEntry>.self, try read(.history))?.elements ?? [])
            .filter { FileManager.default.fileExists(atPath: historyImageURL($0).path) }
            .sorted { $0.createdAt > $1.createdAt }
    }

    public nonisolated func historyImageURL(_ entry: TryOnHistoryEntry) -> URL {
        historyFolder.appending(path: entry.fileName)
    }

    /// The provider deletes its files after a while, so a result is only kept if it is stored here.
    func addToHistory(id: String, image: Data, fileExtension: String, createdAt: Date, shopURL: URL?) throws -> TryOnHistoryEntry {
        let entry = TryOnHistoryEntry(
            id: id, fileName: "\(UUID().uuidString).\(fileExtension)", createdAt: createdAt, shopURL: shopURL
        )
        do {
            try write(image, to: historyImageURL(entry))
            let (kept, unusedFiles) = adding(entry, to: try history())
            try write(kept, to: .history)
            for file in unusedFiles { try? remove(historyFolder.appending(path: file)) }
        } catch {
            try? remove(historyImageURL(entry))
            throw error
        }
        return entry
    }

    /// Picture first: if it cannot be deleted the entry stays visible and the user can retry.
    public func deleteFromHistory(_ entry: TryOnHistoryEntry) throws {
        try remove(historyImageURL(entry))
        try write(try history().filter { $0.id != entry.id }, to: .history)
    }

    // MARK: Size charts

    public func sizeCharts() throws -> [CustomSizeChart] {
        (decode(LossyArray<CustomSizeChart>.self, try read(.sizeCharts))?.elements ?? []).filter(\.isValid)
    }

    /// Adds a chart, or replaces the one with the same ID. Returns false when the limit is reached.
    public func saveSizeChart(id: UUID?, name: String, chart: SizeChart) throws -> Bool {
        var charts = try sizeCharts()
        let new = CustomSizeChart(id: id ?? UUID(), name: name, chart: chart)
        if let index = charts.firstIndex(where: { $0.id == new.id }) {
            charts[index] = new
        } else {
            guard charts.count < CustomSizeChart.maxCount else { return false }
            charts.append(new)
        }
        try write(charts, to: .sizeCharts)
        return true
    }

    public func deleteSizeChart(id: UUID) throws {
        try write(try sizeCharts().filter { $0.id != id }, to: .sizeCharts)
    }

    // MARK: Files

    private func url(_ record: Record) -> URL { root.appending(path: record.fileName) }

    /// Nil when the file does not exist; throws when it exists but cannot be read.
    private func read(_ record: Record) throws -> Data? {
        let url = url(record)
        return FileManager.default.fileExists(atPath: url.path) ? try Data(contentsOf: url) : nil
    }

    private func write(_ value: some Encodable, to record: Record) throws {
        try write(JSONEncoder().encode(value), to: url(record))
    }

    private func write(_ data: Data, to url: URL) throws {
        try FileManager.default.createDirectory(at: url.deletingLastPathComponent(), withIntermediateDirectories: true)
        try data.write(to: url, options: .atomic)
    }

    private func remove(_ url: URL) throws {
        guard FileManager.default.fileExists(atPath: url.path) else { return }
        try FileManager.default.removeItem(at: url)
    }

    private func decode<T: Decodable>(_ type: T.Type, _ data: Data?) -> T? {
        data.flatMap { try? JSONDecoder().decode(type, from: $0) }
    }
}

/// Drops damaged elements instead of the whole list.
private struct LossyArray<Element: Decodable>: Decodable {
    let elements: [Element]

    private struct Slot: Decodable {
        let value: Element?
        init(from decoder: any Decoder) { value = try? Element(from: decoder) }
    }

    init(from decoder: any Decoder) throws {
        elements = try [Slot](from: decoder).compactMap(\.value)
    }
}
