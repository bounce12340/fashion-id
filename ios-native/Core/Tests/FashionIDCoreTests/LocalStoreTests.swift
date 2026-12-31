import Foundation
import Testing
@testable import FashionIDCore

struct LocalStoreTests {
    @Test func survivesARestart() async throws {
        let (store, folder) = makeStore()
        var profile = Profile(fashionID: "FID-ABCDEF", details: .sample(), photos: [:])
        profile.photos[.front] = try await store.addPhoto(Data("me".utf8), slot: .front)
        try await store.saveProfile(profile)
        try await store.grantConsent()

        let restarted = LocalStore(folder: folder)
        #expect(try await restarted.loadProfile() == profile)
        #expect(try await restarted.hasConsent())
        #expect(try await restarted.readPhoto(profile.photos[.front]!) == Data("me".utf8))
    }

    @Test func tellsADamagedProfileFromNoProfile() async throws {
        let (store, folder) = makeStore()
        #expect(try await store.loadProfile() == nil)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        try Data("{".utf8).write(to: folder.appending(path: "profile.json"))
        await #expect(throws: LocalStore.Failure.self) { try await store.loadProfile() }
    }

    @Test func forgetsPhotosWhoseFileIsGone() async throws {
        let (store, _) = makeStore()
        let name = try await store.addPhoto(Data("me".utf8), slot: .side)
        try await store.saveProfile(Profile(fashionID: "F", details: .sample(), photos: [.front: "gone.jpg", .side: name]))
        #expect(try await store.loadProfile()?.photos == [.side: name])
    }

    @Test func dropsExpiredAndDamagedPendingJobs() async throws {
        let (store, folder) = makeStore()
        let now = Date()
        try await store.savePending(PendingTryOn(requestID: "r", jobID: nil, startedAt: now, shopURL: nil))
        #expect(try await store.loadPending(now: now.addingTimeInterval(86_000)) != nil)
        #expect(try await store.loadPending(now: now.addingTimeInterval(86_500)) == nil)
        #expect(try await store.loadPending(now: now.addingTimeInterval(-86_500)) == nil)
        try Data("[]".utf8).write(to: folder.appending(path: "tryon-pending.json"))
        #expect(try await store.loadPending() == nil)
    }

    @Test func keepsHistoryPicturesAndListInStep() async throws {
        let (store, folder) = makeStore()
        for i in 0..<21 {
            _ = try await store.addToHistory(id: "\(i)", image: Data("\(i)".utf8), fileExtension: "png", createdAt: Date(timeIntervalSince1970: Double(i)), shopURL: nil)
        }
        let results = folder.appending(path: "tryon-results")
        func files() throws -> Int { try FileManager.default.contentsOfDirectory(atPath: results.path).count }
        var history = try await store.history()
        #expect(history.map(\.id) == (1...20).reversed().map(String.init))
        #expect(try files() == 20)

        try await store.deleteFromHistory(history[0])
        try FileManager.default.removeItem(at: store.historyImageURL(history[1]))
        history = try await store.history()
        #expect(history.first?.id == "18")
        #expect(history.count == 18)
    }

    @Test func ignoresDamagedHistoryEntriesOnly() async throws {
        let (store, folder) = makeStore()
        let entry = try await store.addToHistory(id: "ok", image: Data("x".utf8), fileExtension: "png", createdAt: Date(), shopURL: nil)
        let file = folder.appending(path: "tryon-history.json")
        let list = String(decoding: try Data(contentsOf: file), as: UTF8.self)
        try Data((#"[{"id":7},null,"# + list.dropFirst()).utf8).write(to: file)
        #expect(try await store.history() == [entry])
    }

    @Test func limitsSizeChartsButCanStillReplaceOne() async throws {
        let (store, _) = makeStore()
        for i in 0..<CustomSizeChart.maxCount { #expect(try await store.saveSizeChart(id: nil, name: "\(i)", chart: .standardUS)) }
        #expect(try await store.saveSizeChart(id: nil, name: "extra", chart: .standardUS) == false)
        let third = try await store.sizeCharts()[2]
        #expect(try await store.saveSizeChart(id: third.id, name: "New", chart: .standardUS))
        #expect(try await store.sizeCharts()[2].name == "New")
        try await store.deleteSizeChart(id: third.id)
        #expect(try await store.sizeCharts().count == CustomSizeChart.maxCount - 1)
    }

    @Test func ignoresChartsThatWouldMislead() async throws {
        let (store, _) = makeStore()
        let reversed = SizeChart(unit: .inches, rows: [SizeChartRow(size: "S", ranges: [.bust: SizeRange(min: 35, max: 34)])])
        for chart in [reversed, SizeChart(unit: .inches, rows: [])] { _ = try await store.saveSizeChart(id: nil, name: "bad", chart: chart) }
        #expect(try await store.sizeCharts().isEmpty)
    }

    @Test func deletesEverything() async throws {
        let (store, folder) = makeStore()
        _ = try await store.addPhoto(Data("me".utf8), slot: .front)
        _ = try await store.addToHistory(id: "1", image: Data("x".utf8), fileExtension: "png", createdAt: Date(), shopURL: nil)
        _ = try await store.saveSizeChart(id: nil, name: "A", chart: .standardUS)
        try await store.grantConsent()
        try await store.savePending(PendingTryOn(requestID: "r", jobID: nil, startedAt: Date(), shopURL: nil))
        try await store.saveProfile(Profile(fashionID: "F", details: .sample(), photos: [:]))
        try await store.deleteEverything()
        #expect(try FileManager.default.contentsOfDirectory(atPath: folder.path).isEmpty)
        try await store.deleteEverything()
    }
}
