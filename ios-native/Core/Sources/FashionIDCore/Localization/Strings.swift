import Foundation

/// The texts of one language. The app can use another language than the device, so this cannot rely on
/// `String(localized:)`, which always follows the system.
public struct Strings: Sendable {
    public let language: AppLanguage
    private let table: [String: String]

    public init(_ language: AppLanguage) {
        self.language = language
        table = Self.loadTable(language)
    }

    public subscript(_ key: L10nKey) -> String { table[key.rawValue] ?? key.rawValue }

    /// Replaces `{name}` placeholders, which every language can put in its own order.
    public func callAsFunction(_ key: L10nKey, _ values: KeyValuePairs<String, any CustomStringConvertible>) -> String {
        // Split instead of repeated replacing, so a value that itself contains "{…}" is left alone.
        self[key].replacing(/\{(\w+)\}/) { match in
            values.first { $0.key == match.output.1 }.map { String(describing: $0.value) } ?? String(match.output.0)
        }
    }

    static func loadTable(_ language: AppLanguage) -> [String: String] {
        // The Swift package tools rename "zh-Hant" to "zh-hant", Xcode does not, and iOS file names are case-sensitive.
        let folder = Bundle.module.localizations.first { $0.lowercased() == language.rawValue.lowercased() }
        guard
            let url = Bundle.module.url(
                forResource: "Localizable", withExtension: "strings", subdirectory: nil, localization: folder
            ),
            let data = try? Data(contentsOf: url),
            let table = try? PropertyListSerialization.propertyList(from: data, format: nil) as? [String: String]
        else { return [:] }
        return table
    }
}
