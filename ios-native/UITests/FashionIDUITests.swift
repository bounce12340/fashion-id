import XCTest

/// Drives the real app in the simulator against the real proxy code with a fake AI provider behind it
/// (see `scripts/fake-fashn.mjs`). Every step leaves a screenshot in the test report.
@MainActor
final class FashionIDUITests: XCTestCase {
    private var app = XCUIApplication()
    private let folder = "ui-\(UUID().uuidString)"

    override func setUp() async throws {
        continueAfterFailure = false
    }

    private func launch(language: String) {
        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(\(language))", "-AppleLocale", language]
        app.launchEnvironment = ["FASHION_ID_TEST_PROXY": "http://localhost:8787", "FASHION_ID_TEST_FOLDER": folder]
        app.launch()
    }

    /// From an empty app to a try-on result, then a restart, the history and deleting everything.
    func testWholeJourney() {
        launch(language: "en")
        snapshot("01-welcome")
        app.buttons["Create My Fashion ID"].tap()

        // Continuing with an empty form points out what is missing.
        tapInForm(app.buttons["Continue"])
        XCTAssertTrue(app.staticTexts["This field is required."].firstMatch.waitForExistence(timeout: 5))
        snapshot("02-missing-fields")
        fillForm(name: "First Name", bust: "Bust", waist: "Waist", hips: "Hips", done: "Done", tag: "Casual")
        snapshot("03-measurements")
        tapInForm(app.buttons["Continue"])

        XCTAssertTrue(app.navigationBars["Add Your Photos"].waitForExistence(timeout: 5))
        pickPhoto(opening: app.buttons["Front"])
        let create = app.buttons["Create My Fashion ID"]
        XCTAssertTrue(create.waitForExistence(timeout: 20), "the photo was not added")
        snapshot("04-photos")
        create.tap()

        let start = app.buttons["Get Started"]
        XCTAssertTrue(start.waitForExistence(timeout: 10))
        snapshot("05-created")
        start.tap()
        XCTAssertTrue(id.waitForExistence(timeout: 5))
        let fashionID = id.label
        snapshot("06-home")

        // Size check: 36 / 28 / 38 inches is an M in the built-in chart.
        tab("Size").tap()
        XCTAssertTrue(element(containing: "Suggested size, M").waitForExistence(timeout: 5))
        snapshot("07-size")

        // Try-on with a garment link; the consent question comes first.
        tab("Try On").tap()
        snapshot("08-try-on")
        let link = app.textFields["garment-link"]
        link.tap()
        link.typeText("https://shop.example.com/dress.jpg\n")
        scrollTo(app.buttons["Generate Try-On"]).tap()
        let agree = app.buttons["I Agree"]
        XCTAssertTrue(agree.waitForExistence(timeout: 5))
        snapshot("09-consent")
        agree.tap()
        XCTAssertTrue(result.waitForExistence(timeout: 60), "no try-on result")
        snapshot("10-result")

        // Report it.
        scrollTo(app.buttons["Report this image"]).tap()
        let send = app.buttons["Send Report"]
        XCTAssertTrue(send.waitForExistence(timeout: 5))
        snapshot("11-report")
        send.tap()
        XCTAssertTrue(app.alerts["Thank you. Your report has been sent."].waitForExistence(timeout: 15))
        app.alerts.buttons["Close"].tap()

        // After a restart the profile and the result are still there.
        app.terminate()
        launch(language: "en")
        XCTAssertTrue(id.waitForExistence(timeout: 10))
        XCTAssertEqual(id.label, fashionID)
        app.navigationBars.buttons["Settings"].tap()
        XCTAssertTrue(element(containing: "Granted").waitForExistence(timeout: 5))
        snapshot("12-settings")
        app.buttons["Try-On History"].tap()
        let entry = app.scrollViews.buttons.firstMatch
        XCTAssertTrue(entry.waitForExistence(timeout: 5))
        snapshot("13-history")
        entry.tap()
        XCTAssertTrue(result.waitForExistence(timeout: 10))
        app.navigationBars.buttons["Delete"].tap()
        app.alerts.buttons["Delete"].tap()
        XCTAssertTrue(app.staticTexts["No try-ons yet. Finished results will show up here."].waitForExistence(timeout: 5))
        app.navigationBars.buttons.firstMatch.tap()

        // Delete the account: back to the start.
        scrollTo(app.buttons["Delete Account"]).tap()
        app.alerts.buttons["Delete"].tap()
        XCTAssertTrue(app.buttons["Create My Fashion ID"].waitForExistence(timeout: 10))
    }

    /// The same screens in Traditional Chinese, a size chart from a shop, and switching the language in the app.
    func testTraditionalChineseAndSizeCharts() {
        launch(language: "zh-Hant")
        snapshot("zh-01-welcome")
        app.buttons["建立我的時尚ID"].tap()
        fillForm(name: "名字", bust: "胸圍", waist: "腰圍", hips: "臀圍", done: "完成", tag: "休閒")
        snapshot("zh-02-measurements")
        tapInForm(app.buttons["繼續"])
        let skip = app.buttons["先不加照片，直接建立"]
        XCTAssertTrue(skip.waitForExistence(timeout: 5))
        snapshot("zh-03-photos")
        skip.tap()
        let start = app.buttons["開始使用"]
        XCTAssertTrue(start.waitForExistence(timeout: 10))
        start.tap()
        XCTAssertTrue(app.staticTexts["fashion-id"].firstMatch.waitForExistence(timeout: 5))
        snapshot("zh-04-home")

        app.buttons["分享我的ID"].tap()
        XCTAssertTrue(app.buttons["分享ID"].waitForExistence(timeout: 5))
        snapshot("zh-05-share")
        app.navigationBars.buttons.firstMatch.tap()

        tab("試穿").tap()
        snapshot("zh-06-try-on")
        scrollTo(app.buttons["生成試穿效果"]).tap()
        XCTAssertTrue(app.alerts.firstMatch.waitForExistence(timeout: 5), "must ask for a photo")
        app.alerts.buttons.firstMatch.tap()

        tab("尺碼").tap()
        app.buttons["我的尺碼表"].tap()
        app.buttons["新增尺碼表"].tap()
        snapshot("zh-07-chart-editor")
        app.navigationBars.buttons["取消"].tap()
        app.navigationBars.buttons.firstMatch.tap()
        snapshot("zh-08-size")

        tab("我的ID").tap()
        app.navigationBars.buttons["設定"].tap()
        snapshot("zh-09-settings")
        app.buttons.matching(NSPredicate(format: "label CONTAINS '繁體中文'")).firstMatch.tap()
        app.buttons["日本語"].tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH '言語'")).firstMatch.waitForExistence(timeout: 5))
        snapshot("ja-settings")
    }

    // MARK: - Elements

    private var id: XCUIElement { app.staticTexts["fashion-id"].firstMatch }
    private var result: XCUIElement { app.images["try-on-result"] }
    /// The tab bar of iOS 26 contains every button twice.
    private func tab(_ name: String) -> XCUIElement { app.tabBars.buttons[name].firstMatch }
    private func element(containing text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    // MARK: - Steps

    private func fillForm(name: String, bust: String, waist: String, hips: String, done: String, tag: String) {
        scrollTo(app.textFields[name], up: false)
        type("Ava", into: name, done: done)
        type("36", into: bust, done: done)
        type("28", into: waist, done: done)
        type("38", into: hips, done: done)
        scrollTo(app.buttons[tag]).tap()
    }

    private func type(_ text: String, into field: String, done: String) {
        let input = scrollTo(app.textFields[field])
        input.tap()
        input.typeText(text)
        app.toolbars.buttons[done].firstMatch.tap()
    }

    private func tapInForm(_ button: XCUIElement) { scrollTo(button).tap() }

    private func pickPhoto(opening button: XCUIElement) {
        XCTAssertTrue(button.waitForExistence(timeout: 5))
        button.tap()
        // The picker runs in another process, but its photos are visible to the test.
        let photo = app.images.matching(identifier: "PXGGridLayout-Info").firstMatch
        XCTAssertTrue(photo.waitForExistence(timeout: 30), "the photo picker did not show photos")
        snapshot("04-photo-picker")
        // The element belongs to the picker's process and counts as "not hittable", so tap its position.
        photo.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
    }

    @discardableResult
    private func scrollTo(_ element: XCUIElement, up: Bool = true) -> XCUIElement {
        // Content also scrolls behind the tab bar, where a tap would hit the bar.
        let bottom = app.tabBars.firstMatch.exists ? app.tabBars.firstMatch.frame.minY : app.frame.maxY
        for _ in 0..<8 where !(element.exists && element.isHittable && element.frame.maxY <= bottom) {
            if up { app.swipeUp(velocity: .slow) } else { app.swipeDown(velocity: .slow) }
        }
        XCTAssertTrue(element.waitForExistence(timeout: 5), "\(element) not found")
        return element
    }

    private func snapshot(_ name: String) {
        // Let transitions finish.
        Thread.sleep(forTimeInterval: 0.8)
        let attachment = XCTAttachment(screenshot: app.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
