import FashionIDCore
import SwiftUI

@main
struct FashionIDApp: App {
    @State private var app = AppModel.launch()

    var body: some Scene {
        WindowGroup {
            RootView()
                .environment(app)
                .environment(\.locale, app.strings.language.locale)
                .tint(.goldText)
        }
    }
}

private extension AppModel {
    static func launch() -> AppModel {
        let config = AppConfig(infoDictionary: Bundle.main.infoDictionary ?? [:])
        #if DEBUG
        // UI tests talk to a proxy on this computer and start with an empty folder of their own.
        let environment = ProcessInfo.processInfo.environment
        if let proxy = environment["FASHION_ID_TEST_PROXY"].flatMap(URL.init(string:)),
           let folder = environment["FASHION_ID_TEST_FOLDER"] {
            return AppModel(
                config: AppConfig(
                    tryOnProxy: proxy, privacyPolicy: config.privacyPolicy, terms: config.terms, version: config.version
                ),
                store: LocalStore(folder: .temporaryDirectory.appending(path: folder, directoryHint: .isDirectory))
            )
        }
        #endif
        return AppModel(config: config)
    }
}
