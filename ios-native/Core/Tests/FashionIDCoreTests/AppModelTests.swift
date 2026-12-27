import Foundation
import Testing
@testable import FashionIDCore

@MainActor
struct AppModelTests {
    private let proxy = FakeProxy()
    private let defaults = UserDefaults(suiteName: "fid-\(UUID().uuidString)")!

    private func makeApp(_ store: LocalStore) -> AppModel {
        let config = AppConfig(tryOnProxy: FakeProxy.base, privacyPolicy: nil, terms: nil, version: "1")
        return AppModel(config: config, store: store, defaults: defaults, client: makeClient(proxy))
    }

    @Test func createsAProfileThatSurvivesARestart() async throws {
        let (store, _) = makeStore()
        let app = makeApp(store)
        #expect(app.status == .loading)
        await app.load()
        #expect(app.status == .loaded(nil))
        try await app.createProfile(.sample(), photos: [.front: Data("me".utf8)])
        #expect(app.isShowingNewProfile)
        app.finishOnboarding()
        #expect(!app.isShowingNewProfile)

        let restarted = makeApp(store)
        await restarted.load()
        #expect(restarted.profile == app.profile && restarted.profile != nil)
        #expect(!restarted.isShowingNewProfile)
        #expect(try Data(contentsOf: #require(restarted.photoURL(.front))) == Data("me".utf8))
    }

    @Test func neverReplacesAnExistingProfile() async throws {
        let (store, folder) = makeStore()
        let app = makeApp(store)
        try await app.createProfile(.sample(), photos: [:])
        await #expect(throws: AppModel.CreationError.self) { try await makeApp(store).createProfile(.sample(), photos: [:]) }

        // A damaged profile must not be overwritten either.
        try Data("{".utf8).write(to: folder.appending(path: "profile.json"))
        let other = makeApp(store)
        await other.load()
        #expect(other.status == .failed)
        await #expect(throws: (any Error).self) { try await other.createProfile(.sample(), photos: [:]) }
        try await other.deleteAccount()
        #expect(other.status == .loaded(nil))
    }

    @Test func editingKeepsTheIDAndPhotos() async throws {
        let app = makeApp(makeStore().store)
        try await app.createProfile(.sample(), photos: [.front: Data("me".utf8)])
        let before = try #require(app.profile)
        try await app.updateProfile(.sample(bust: 92, waist: 70, hips: 95, unit: .centimeters))
        #expect(app.profile?.fashionID == before.fashionID && app.profile?.photos == before.photos)
        #expect(app.profile?.details.unit == .centimeters)
    }

    @Test func replacingAPhotoDeletesTheOldFile() async throws {
        let app = makeApp(makeStore().store)
        try await app.createProfile(.sample(), photos: [.back: Data("old".utf8)])
        let old = try #require(app.photoURL(.back))
        try await app.setPhoto(Data("new".utf8), for: .back)
        let new = try #require(app.photoURL(.back))
        #expect(try Data(contentsOf: new) == Data("new".utf8))
        #expect(!FileManager.default.fileExists(atPath: old.path))
        try await app.setPhoto(nil, for: .back)
        #expect(app.photoURL(.back) == nil && !FileManager.default.fileExists(atPath: new.path))
    }

    @Test func deletingTheAccountStopsARunningTryOn() async throws {
        let (store, folder) = makeStore()
        let app = makeApp(store)
        try await app.createProfile(.sample(), photos: [.front: Data("me".utf8)])
        try await store.grantConsent()
        app.tryOn.link = "https://shop.example.com/dress"
        await proxy.script("download", .silence)
        let running = Task { await app.tryOn.generate(profilePhoto: app.profile?.photos[.front]) }
        while await proxy.count("download") == 0 { await Task.yield() }
        try await app.deleteAccount()
        await running.value
        #expect(app.status == .loaded(nil) && app.tryOn.result == nil && app.tryOn.link.isEmpty)
        #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path).isEmpty)
    }

    @Test func remembersTheLanguage() {
        let (store, _) = makeStore()
        makeApp(store).setLanguage(.korean)
        #expect(makeApp(store).strings.language == .korean)
    }
}
