import FashionIDCore
import SwiftUI

struct RootView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.scenePhase) private var scenePhase

    var body: some View {
        ZStack {
            switch app.status {
            case .loading: ProgressView().frame(maxWidth: .infinity, maxHeight: .infinity).background(.ivory)
            case .failed: LoadFailedView()
            case .loaded(nil): OnboardingView()
            case .loaded(let profile?):
                if app.isShowingNewProfile { ProfileCreatedView(profile: profile) } else { MainView(profile: profile) }
            }
        }
        // Softens the change between the black page with the new ID and the light pages around it.
        .animation(.appear, value: app.isShowingNewProfile)
        .task { await app.load() }
        .onChange(of: scenePhase, initial: true) { _, phase in
            // A try-on that was interrupted has already been paid for, so pick it up again.
            if phase == .active { Task { await app.tryOn.resume() } }
        }
    }
}

/// Never shown as "no profile": continuing with onboarding would overwrite data that may only be unreadable now.
private struct LoadFailedView: View {
    @Environment(AppModel.self) private var app
    @State private var isConfirming = false
    @State private var problem: String?

    var body: some View {
        let t = app.strings
        ContentUnavailableView {
            Label(t[.loadErrorTitle], systemImage: "exclamationmark.triangle")
        } description: {
            Text(t[.loadErrorMsg])
        } actions: {
            Button(t[.commonRetry]) { Task { await app.load() } }.buttonStyle(.main)
            Button(t[.loadStartOver], role: .destructive) { isConfirming = true }.padding(.top, 8)
        }
        .background(.ivory)
        .deleteAccountConfirmation(isPresented: $isConfirming, problem: $problem)
    }
}

enum AppTab: Hashable { case home, tryOn, size }

struct MainView: View {
    let profile: Profile

    @Environment(AppModel.self) private var app
    @State private var tab = AppTab.home

    var body: some View {
        let t = app.strings
        TabView(selection: $tab) {
            NavigationStack { HomeView(profile: profile, tab: $tab).withRoutes(profile) }
                .tabItem { Label(t[.tabMyId], systemImage: "person.text.rectangle") }
                .tag(AppTab.home)
            NavigationStack { TryOnView(profile: profile).withRoutes(profile) }
                .tabItem { Label(t[.tabTryOn], systemImage: "sparkles") }
                .tag(AppTab.tryOn)
            NavigationStack { SizeCheckView(profile: profile).withRoutes(profile) }
                .tabItem { Label(t[.tabSize], systemImage: "ruler") }
                .tag(AppTab.size)
        }
    }
}

enum Route: Hashable {
    case settings, managePhotos, history, sizeCharts, shareID
    case result(TryOnHistoryEntry)
}

private extension View {
    func withRoutes(_ profile: Profile) -> some View {
        navigationDestination(for: Route.self) { route in
            switch route {
            case .settings: SettingsView(profile: profile)
            case .managePhotos: ManagePhotosView()
            case .history: HistoryView()
            case .sizeCharts: SizeChartsView(defaultUnit: profile.details.unit)
            case .shareID: ShareIDView(fashionID: profile.fashionID)
            case .result(let entry): HistoryEntryView(entry: entry)
            }
        }
    }
}
