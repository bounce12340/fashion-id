import Foundation

/// The raw values are what the proxy expects.
public enum GarmentCategory: String, Codable, CaseIterable, Sendable {
    case tops, bottoms, dresses, outerwear
}

public struct TryOnError: Error, Equatable, Sendable {
    public enum Code: Sendable, CaseIterable {
        /// No proxy in this build.
        case notConfigured
        /// No connection to the server; nothing was started.
        case network
        /// The submit got no answer and the server could not be asked yet whether the job exists.
        case unconfirmed
        /// Too many requests from this device in the last minute.
        case rateLimited
        /// Personal or app-wide daily quota used up.
        case dailyLimit
        /// Provider or limiter temporarily overloaded.
        case busy
        case imageTooLarge
        /// An image could not be read or was rejected.
        case invalidImage
        /// The product page has no usable picture.
        case noProductImage
        /// Any other error answer of the proxy or provider.
        case server
        /// Unexpected payload shape.
        case invalidResponse
        /// The provider reported that generation failed.
        case failed
        /// No answer in time; an accepted job may still finish.
        case timeout
        case cancelled
    }

    public let code: Code
    /// True when repeating the same status check may succeed (network blips, 5xx, 429).
    public let isTransient: Bool
    /// The proxy's own error code, if the proxy answered.
    public let proxyError: String?

    init(_ code: Code, transient: Bool = false, proxyError: String? = nil) {
        self.code = code
        isTransient = transient
        self.proxyError = proxyError
    }

    /// Maps an error answer of the proxy (`{ error }` + HTTP status).
    init(status: Int, proxyError: String?) {
        let known: Code? = switch proxyError {
        case "rate_limited": .rateLimited
        case "ip_daily_limit_reached", "daily_limit_reached": .dailyLimit
        case "payload_too_large": .imageTooLarge
        case "invalid_image": .invalidImage
        case "no_product_image": .noProductImage
        case "upstream_busy", "limiter_unavailable": .busy
        // The hosting platform can answer 413/429 itself, without our JSON body.
        case nil where status == 413: .imageTooLarge
        case nil where status == 429: .rateLimited
        default: nil
        }
        self.init(known ?? .server, transient: status == 429 || status >= 500, proxyError: proxyError)
    }
}

/// A try-on that was sent and is probably paid for, but whose result has not been received yet.
public struct PendingTryOn: Codable, Equatable, Sendable {
    static let maxAge: TimeInterval = 24 * 60 * 60

    /// Chosen by the app before sending; the server never pays twice for the same one.
    let requestID: String
    /// Nil while the server has not confirmed the submission.
    var jobID: String?
    let startedAt: Date
    let shopURL: URL?

    /// `abs`: after the clock is set back, a record "from the future" must not live forever.
    func isExpired(at now: Date) -> Bool { abs(now.timeIntervalSince(startedAt)) > Self.maxAge }
}

/// A finished try-on stored on this device.
public struct TryOnHistoryEntry: Codable, Hashable, Identifiable, Sendable {
    public static let maxCount = 20

    /// Job ID.
    public let id: String
    /// File name inside the history folder (absolute paths change between app updates).
    public let fileName: String
    public let createdAt: Date
    public let shopURL: URL?
}

/// Adds an entry (replacing one with the same ID), newest first, and reports the files that are no longer used.
func adding(_ entry: TryOnHistoryEntry, to entries: [TryOnHistoryEntry]) -> (kept: [TryOnHistoryEntry], unusedFiles: [String]) {
    let others = entries.filter { $0.id != entry.id }.sorted { $0.createdAt > $1.createdAt }
    // The new entry always stays, even if the clock was set back and it looks older than all others.
    let kept = ([entry] + others.prefix(TryOnHistoryEntry.maxCount - 1)).sorted { $0.createdAt > $1.createdAt }
    let used = Set(kept.map(\.fileName))
    return (kept, entries.map(\.fileName).filter { !used.contains($0) })
}

// MARK: - Reporting a result

/// The raw values are what the proxy expects.
public enum ReportReason: String, Codable, CaseIterable, Sendable {
    case inappropriate
    case wrongBody = "wrong_body"
    case offensive
    case other
}

public struct TryOnReport: Encodable, Equatable, Sendable {
    /// The proxy counts UTF-16 units.
    public static let maxCommentLength = 500

    /// Job ID of the reported result.
    let id: String
    let reason: ReportReason
    let comment: String?

    /// Trims the comment to what the proxy accepts and leaves out an empty one.
    public init(id: String, reason: ReportReason, comment: String) {
        self.id = id
        self.reason = reason
        var text = comment.trimmed
        while text.utf16.count > Self.maxCommentLength { text.removeLast() }
        self.comment = text.isEmpty ? nil : text
    }
}
