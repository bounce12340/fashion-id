import Foundation
import Testing
@testable import FashionIDCore

struct StringsTests {
    private func placeholders(_ text: String) -> [String] { text.matches(of: /\{\w+\}/).map { String($0.output) }.sorted() }

    @Test(arguments: AppLanguage.allCases)
    func everyLanguageHasExactlyTheSameTextsAndPlaceholders(language: AppLanguage) {
        let english = Strings.loadTable(.english), table = Strings.loadTable(language)
        #expect(Set(table.keys) == Set(L10nKey.allCases.map(\.rawValue)))
        for (key, text) in table {
            #expect(!text.isBlank, "\(key)")
            #expect(placeholders(text) == placeholders(english[key] ?? ""), "\(key)")
        }
    }

    @Test func fillsPlaceholdersOnce() {
        let strings = Strings(.english)
        #expect(strings(.homeGreeting, ["name": "{name}"]) == "Hello, {name}")
        #expect(strings(.chartsRowCount, ["n": 3]) == "Sizes: 3 · {unit}")
    }

    @Test func explainsAFitInWords() throws {
        let fit = try #require(recommendSize(for: .sample(hips: 41), chart: .standardUS)?.fits.last)
        #expect(Strings(.traditionalChinese).note(for: fit, size: "M", unit: .inches)
            == "你的臀圍（41 in）超過 M 的範圍（37.5–39.5 in），這個部位可能會偏緊。")
    }
}
