import Foundation

/// The raw value is the BCP 47 tag, which is also the name of the resource folder.
public enum AppLanguage: String, CaseIterable, Sendable, Identifiable {
    case english = "en"
    case traditionalChinese = "zh-Hant"
    case simplifiedChinese = "zh-Hans"
    case korean = "ko"
    case japanese = "ja"

    public var id: String { rawValue }
    public var locale: Locale { Locale(identifier: rawValue) }

    /// Always in the language itself, so everyone finds their own.
    public var nativeName: String {
        switch self {
        case .english: "English"
        case .traditionalChinese: "繁體中文"
        case .simplifiedChinese: "简体中文"
        case .korean: "한국어"
        case .japanese: "日本語"
        }
    }

    /// The first supported language in the user's order of preference, otherwise English.
    public static func preferred(from tags: [String]) -> AppLanguage {
        tags.lazy.compactMap(Self.init(tag:)).first ?? .english
    }

    private init?(tag: String) {
        let parts = tag.lowercased().split(whereSeparator: { $0 == "-" || $0 == "_" })
        switch parts.first {
        case "en": self = .english
        case "ko": self = .korean
        case "ja": self = .japanese
        // iOS reports Cantonese as "yue"; those users read Chinese, not English.
        case "zh", "yue":
            // An explicit script wins over the region: "zh-Hans-HK" is Simplified.
            if parts.contains("hans") {
                self = .simplifiedChinese
            } else if parts.contains(where: { ["hant", "tw", "hk", "mo"].contains($0) }) {
                self = .traditionalChinese
            } else {
                self = .simplifiedChinese
            }
        default: return nil
        }
    }
}
