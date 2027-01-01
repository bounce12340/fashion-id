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

    private func launch(language: String, extraArguments: [String] = []) {
        app = XCUIApplication()
        app.launchArguments = ["-AppleLanguages", "(\(language))", "-AppleLocale", language] + extraArguments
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
        XCTAssertTrue(create.waitForExistence(timeout: 60), "the photo was not added")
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
        XCTAssertTrue(suggestedSize("M").waitForExistence(timeout: 5))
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
        XCTAssertTrue(result.isHittable, "the page must scroll to the result")
        snapshot("10-result")

        // Save it to the photo library; the system asks for permission.
        scrollTo(app.buttons["Save"]).tap()
        let system = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        let allow = system.alerts.buttons.matching(NSPredicate(format: "label BEGINSWITH 'Allow'")).firstMatch
        if allow.waitForExistence(timeout: 5) { allow.tap() }
        XCTAssertTrue(app.buttons["Saved to your photos."].waitForExistence(timeout: 15))
        snapshot("10-saved")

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
        // Only the first size is filled in; the empty second one is ignored.
        type("小店", into: "名稱", done: "完成")
        type("TEST", into: "尺碼", done: "完成")
        type("34", into: "胸圍, 最小", done: "完成")
        type("38", into: "胸圍, 最大", done: "完成")
        scrollTo(app.buttons["儲存尺碼表"]).tap()
        XCTAssertTrue(element(containing: "小店").waitForExistence(timeout: 5))
        snapshot("zh-08-charts")
        app.navigationBars.buttons.firstMatch.tap()
        app.buttons.matching(NSPredicate(format: "label CONTAINS '美國標準'")).firstMatch.tap()
        app.buttons["小店"].tap()
        XCTAssertTrue(suggestedSize("TEST").waitForExistence(timeout: 5))
        snapshot("zh-08-size")

        tab("我的ID").tap()
        app.navigationBars.buttons["設定"].tap()
        snapshot("zh-09-settings")

        // Editing: cancelling with changes asks first, then the change is saved.
        app.buttons["編輯尺寸與個人資料"].tap()
        scrollTo(app.buttons["大膽"]).tap()
        snapshot("zh-10-edit")
        app.navigationBars.buttons["取消"].tap()
        app.alerts.buttons["繼續編輯"].tap()
        scrollTo(app.buttons["儲存變更"]).tap()
        app.navigationBars["設定"].buttons.firstMatch.tap()
        XCTAssertTrue(app.staticTexts["大膽"].waitForExistence(timeout: 5))
        app.navigationBars.buttons["設定"].tap()
        app.buttons.matching(NSPredicate(format: "label CONTAINS '繁體中文'")).firstMatch.tap()
        app.buttons["日本語"].tap()
        XCTAssertTrue(app.buttons.matching(NSPredicate(format: "label BEGINSWITH '言語'")).firstMatch.waitForExistence(timeout: 5))
        snapshot("ja-settings")

        // Large system text.
        app.terminate()
        launch(language: "zh-Hant", extraArguments: ["-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityL"])
        XCTAssertTrue(id.waitForExistence(timeout: 10))
        snapshot("large-1-home")
        tab("試穿").tap()
        snapshot("large-2-try-on")
        tab("尺碼").tap()
        snapshot("large-3-size")
        app.swipeUp()
        snapshot("large-4-size-table")
        tab("我的ID").tap()
        app.navigationBars.buttons["設定"].tap()
        snapshot("large-5-settings")
        app.swipeUp()
        snapshot("large-5-settings-end")
        app.swipeDown()
        app.buttons["編輯尺寸與個人資料"].tap()
        snapshot("large-6-edit")
        app.swipeUp()
        snapshot("large-6-edit-end")
    }

    /// The most demanding data that a real person could enter, and the two languages that no other test shows.
    func testLongestContentInKoreanAndSimplifiedChinese() {
        launch(language: "ko")
        snapshot("ko-01-welcome")
        app.buttons["나의 패션 ID 만들기"].tap()
        // 40 characters are allowed. The measurements are above every size of the built-in chart.
        fillForm(
            name: "이름", bust: "가슴둘레", waist: "허리둘레", hips: "엉덩이둘레", done: "완료", tag: "캐주얼",
            answers: ["Aleksandra Maria Wisniewska-Kowalczyk", "58", "52", "60"]
        )
        for tag in ["미니멀", "볼드", "로맨틱", "포멀", "스트리트"] { scrollTo(app.buttons[tag]).tap() }
        snapshot("ko-02-measurements")
        tapInForm(app.buttons["다음"])
        let skip = app.buttons["사진 없이 만들기"]
        XCTAssertTrue(skip.waitForExistence(timeout: 5))
        snapshot("ko-03-photos")
        skip.tap()
        let start = app.buttons["시작하기"]
        XCTAssertTrue(start.waitForExistence(timeout: 10))
        snapshot("ko-04-created")
        start.tap()
        XCTAssertTrue(id.waitForExistence(timeout: 5))
        snapshot("ko-05-home")
        tab("가상착용").tap()
        snapshot("ko-06-try-on")
        tab("사이즈").tap()
        snapshot("ko-07-size")
        tab("내 ID").tap()
        app.navigationBars.buttons["설정"].tap()
        snapshot("ko-08-settings")

        app.terminate()
        launch(language: "zh-Hans")
        XCTAssertTrue(id.waitForExistence(timeout: 10))
        snapshot("hans-01-home")
        tab("试穿").tap()
        snapshot("hans-02-try-on")
        tab("尺码").tap()
        snapshot("hans-03-size")
        tab("我的ID").tap()
        app.navigationBars.buttons["设置"].tap()
        snapshot("hans-04-settings")
        app.buttons["编辑尺寸与个人资料"].tap()
        snapshot("hans-05-edit")
    }

    // MARK: - Elements

    private var id: XCUIElement { app.staticTexts["fashion-id"].firstMatch }
    private var result: XCUIElement { app.images["try-on-result"] }
    /// The tab bar of iOS 26 contains every button twice.
    private func tab(_ name: String) -> XCUIElement { app.tabBars.buttons[name].firstMatch }
    /// The card is read as one text: "Suggested size, M". The separator depends on the language.
    private func suggestedSize(_ size: String) -> XCUIElement {
        app.staticTexts.matching(identifier: "suggested-size").matching(NSPredicate(format: "label ENDSWITH %@", size)).firstMatch
    }
    private func element(containing text: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", text)).firstMatch
    }

    // MARK: - Steps

    private func fillForm(
        name: String, bust: String, waist: String, hips: String, done: String, tag: String,
        answers: [String] = ["Ava", "36", "28", "38"]
    ) {
        scrollTo(app.textFields[name], up: false)
        type(answers[0], into: name, done: done)
        type(answers[1], into: bust, done: done)
        type(answers[2], into: waist, done: done)
        type(answers[3], into: hips, done: done)
        scrollTo(app.buttons[tag]).tap()
    }

    private func type(_ text: String, into field: String, done: String) {
        let input = scrollTo(app.textFields[field].firstMatch)
        focus(input)
        input.typeText(text)
        app.toolbars.buttons[done].firstMatch.tap()
    }

    /// Loading a keyboard for the first time can freeze a slow CI simulator for 15 seconds or more, and the field then
    /// loses the focus right after the keyboard appears. Only after such a freeze a second tap is allowed, as a person
    /// would do. At normal speed a lost focus is a bug in the app and typing fails.
    private func focus(_ input: XCUIElement) {
        let start = Date()
        input.tap()
        guard Date().timeIntervalSince(start) > 5 else { return }
        Thread.sleep(forTimeInterval: 1)
        guard input.value(forKey: "hasKeyboardFocus") as? Bool != true else { return }
        XCTContext.runActivity(named: "The simulator froze and the field lost the focus: tapping again") { _ in input.tap() }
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
