import Foundation

public enum BodyRatio: String, Codable, CaseIterable, Sendable {
    case longerTorso, equal, longerLegs
}

public enum StyleTag: String, Codable, CaseIterable, Sendable {
    case casual, minimalist, bold, romantic, formal, streetwear
}

public enum PhotoSlot: String, Codable, CodingKeyRepresentable, CaseIterable, Sendable {
    case front, side, back
}

/// Everything the user enters in the measurements form, already validated.
public struct ProfileDraft: Codable, Equatable, Sendable {
    public var firstName: String
    public var unit: LengthUnit
    public var bust: Double
    public var waist: Double
    public var hips: Double
    /// Optional: no size chart and no try-on uses these.
    public var height: Double?
    public var shoulderWidth: Double?
    public var armLength: Double?
    public var bodyRatio: BodyRatio
    /// In the order of `StyleTag.allCases`.
    public var styleTags: [StyleTag]
}

public struct Profile: Codable, Equatable, Sendable {
    public let fashionID: String
    public var details: ProfileDraft
    /// File names inside the photo folder. A missing key means "no photo".
    public var photos: [PhotoSlot: String]
}

extension Profile {
    /// Human-readable JSON. Photo files are not embedded; only which slots are filled.
    public func exportJSON(at date: Date) throws -> Data {
        struct Export: Encodable {
            let exportedAt: Date
            let fashionID: String
            let profile: ProfileDraft
            let photos: [PhotoSlot]
        }
        let encoder = JSONEncoder()
        encoder.dateEncodingStrategy = .iso8601
        encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try encoder.encode(Export(
            exportedAt: date, fashionID: fashionID, profile: details,
            photos: PhotoSlot.allCases.filter { photos[$0] != nil }
        ))
    }
}

// MARK: - Fashion ID

public enum FashionID {
    /// No 0/O/1/I, to avoid look-alike characters when the ID is read aloud or typed.
    static let alphabet = Array("ABCDEFGHJKLMNPQRSTUVWXYZ23456789")

    /// For example "FID-K7P2QX".
    static func generate() -> String {
        "FID-" + String((0..<6).map { _ in alphabet.randomElement()! })
    }
}
