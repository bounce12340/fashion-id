import Foundation

/// Rules for links that come from the user or the server.
public enum WebLink {
    /// Only full https links to a public-looking host: no other scheme, no whitespace.
    public static func https(_ text: String) -> URL? {
        let text = text.trimmed
        guard text.wholeMatch(of: /(?i)https:\/\/[^\s\/?#]+\.[^\s\/?#]+([\/?#]\S*)?/) != nil else { return nil }
        return URL(string: text)
    }

    /// The link behind the "shop" button: only product pages, never a bare image file.
    static func shopURL(for garmentLink: URL) -> URL? {
        // The formats the proxy hands to the provider without looking for a product picture.
        ["jpg", "jpeg", "png", "webp"].contains(garmentLink.pathExtension.lowercased()) ? nil : garmentLink
    }
}
