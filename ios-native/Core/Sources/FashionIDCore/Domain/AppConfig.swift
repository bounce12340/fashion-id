import Foundation

/// Values set per build (see `Config/App.xcconfig`). Everything here ships inside the app and is public:
/// secrets such as the FASHN key live only in the proxy.
public struct AppConfig: Sendable {
    /// Address of the try-on proxy. Nil = try-on is disabled in this build.
    public let tryOnProxy: URL?
    /// Nil = the link is hidden.
    public let privacyPolicy: URL?
    public let terms: URL?
    public let version: String

    public init(tryOnProxy: URL?, privacyPolicy: URL?, terms: URL?, version: String) {
        self.tryOnProxy = tryOnProxy
        self.privacyPolicy = privacyPolicy
        self.terms = terms
        self.version = version
    }

    public init(infoDictionary info: [String: Any]) {
        func url(_ key: String) -> URL? { Self.url(fromSetting: info[key] as? String) }
        self.init(
            tryOnProxy: url("FIDTryOnProxy"), privacyPolicy: url("FIDPrivacyPolicy"), terms: url("FIDTerms"),
            version: info["CFBundleShortVersionString"] as? String ?? ""
        )
    }

    /// Settings are written without "https://", because `//` starts a comment in .xcconfig files. It is added
    /// here, so body photos can never leave a released app unencrypted.
    static func url(fromSetting value: String?) -> URL? {
        var value = (value ?? "").trimmed
        if value.lowercased().hasPrefix("https://") { value.removeFirst("https://".count) }
        while value.hasSuffix("/") { value.removeLast() }
        guard !value.contains("://") else { return nil }
        return WebLink.https("https://" + value)
    }
}
