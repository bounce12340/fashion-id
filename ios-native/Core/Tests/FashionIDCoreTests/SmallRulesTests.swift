import Foundation
import Testing
@testable import FashionIDCore

struct SmallRulesTests {
    @Test(arguments: [
        ("zh-Hant-TW", AppLanguage.traditionalChinese), ("zh-TW", .traditionalChinese), ("zh_HK", .traditionalChinese),
        ("zh-MO", .traditionalChinese), ("yue-Hant-HK", .traditionalChinese), ("zh-Hans-HK", .simplifiedChinese),
        ("zh-CN", .simplifiedChinese), ("zh-SG", .simplifiedChinese), ("zh", .simplifiedChinese),
        ("ko-KR", .korean), ("ja", .japanese), ("en-US", .english), ("fr-FR", .english), ("", .english),
    ])
    func picksTheLanguageForALocale(tag: String, language: AppLanguage) {
        #expect(AppLanguage.preferred(from: [tag]) == language)
    }

    @Test func usesTheFirstSupportedPreference() {
        #expect(AppLanguage.preferred(from: ["fr-FR", "ja-JP", "en"]) == .japanese)
        #expect(AppLanguage.preferred(from: []) == .english)
    }

    @Test func acceptsOnlyFullHTTPSLinks() {
        #expect(WebLink.https(" https://www.zara.com/us/en/dress-p123.html?v1=2 ") != nil)
        for bad in ["http://zara.com/x", "zara.com/x", "https://localhost", "https://a b.com", "file:///a.jpg", "javascript:alert(1)", ""] {
            #expect(WebLink.https(bad) == nil, "\(bad)")
        }
    }

    @Test func offersAShopLinkForProductPagesOnly() {
        let page = URL(string: "https://shop.example.com/p?img=a.jpg")!
        #expect(WebLink.shopURL(for: page) == page)
        #expect(WebLink.shopURL(for: URL(string: "https://cdn.example.com/a/b.JPG?w=100")!) == nil)
    }

    @Test func buildSettingsBecomeHTTPSOnly() {
        #expect(AppConfig.url(fromSetting: "proxy.example.com/")?.absoluteString == "https://proxy.example.com")
        #expect(AppConfig.url(fromSetting: "https://example.com/privacy")?.absoluteString == "https://example.com/privacy")
        for bad in [nil, "", "  ", "http://proxy.example.com", "localhost"] { #expect(AppConfig.url(fromSetting: bad) == nil) }
        let config = AppConfig(infoDictionary: ["FIDTryOnProxy": "proxy.example.com", "FIDTerms": "", "CFBundleShortVersionString": "1.0.0"])
        #expect(config.tryOnProxy != nil && config.terms == nil && config.version == "1.0.0")
    }

    @Test func generatesReadableIDs() {
        for _ in 0..<200 { #expect(FashionID.generate().wholeMatch(of: /FID-[A-HJ-NP-Z2-9]{6}/) != nil) }
    }

    @Test func exportsNoPhotoNames() throws {
        let profile = Profile(fashionID: "FID-ABCDEF", details: .sample(), photos: [.front: "front-secret.jpg"])
        let text = String(decoding: try profile.exportJSON(at: Date(timeIntervalSince1970: 0)), as: UTF8.self)
        #expect(text.contains("FID-ABCDEF") && text.contains("1970-01-01T00:00:00Z") && text.contains("\"front\""))
        #expect(!text.contains("secret"))
    }

    @Test func mapsProxyErrors() {
        #expect(TryOnError(status: 429, proxyError: "daily_limit_reached").code == .dailyLimit)
        #expect(TryOnError(status: 422, proxyError: "no_product_image").code == .noProductImage)
        #expect(TryOnError(status: 413, proxyError: nil).code == .imageTooLarge)
        #expect(TryOnError(status: 429, proxyError: nil) == TryOnError(.rateLimited, transient: true))
        #expect(TryOnError(status: 404, proxyError: "not_found") == TryOnError(.server, proxyError: "not_found"))
        #expect(TryOnError(status: 502, proxyError: nil).isTransient)
    }

    @Test func trimsReportCommentsWithoutBreakingEmoji() {
        #expect(TryOnReport(id: "j", reason: .other, comment: "  ").comment == nil)
        let long = TryOnReport(id: "j", reason: .other, comment: String(repeating: "a", count: 499) + "👗👗")
        #expect(long.comment == String(repeating: "a", count: 499))
    }

    @Test func keepsTheNewestTwentyResults() {
        func entry(_ i: Int, file: String? = nil) -> TryOnHistoryEntry {
            TryOnHistoryEntry(id: "\(i)", fileName: file ?? "\(i).png", createdAt: Date(timeIntervalSince1970: Double(i)), shopURL: nil)
        }
        let full = (1...20).map { entry($0) }
        let added = adding(entry(21), to: full)
        #expect(added.kept.map(\.id) == (2...21).reversed().map(String.init))
        #expect(added.unusedFiles == ["1.png"])
        // The clock was set back: the new entry stays although it looks like the oldest.
        #expect(adding(entry(0), to: full).kept.contains { $0.id == "0" })
        #expect(adding(entry(5, file: "new.png"), to: full).unusedFiles == ["5.png"])
    }
}
