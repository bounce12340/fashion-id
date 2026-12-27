import Foundation
import Testing
@testable import FashionIDCore

/// The try-on screen from the user's point of view, on top of the real session, store and client.
@MainActor
struct TryOnFlowTests {
    private let proxy = FakeProxy()
    private let page = "https://shop.example.com/dress"

    private func makeModel(consent: Bool = true, configured: Bool = true) async throws -> (model: TryOnModel, store: LocalStore) {
        let (store, _) = makeStore()
        if consent { try await store.grantConsent() }
        let model = TryOnModel(client: makeClient(proxy, configured: configured), store: store)
        model.pickedModelPhoto = Data("me".utf8)
        model.link = page
        return (model, store)
    }

    private var paid: Int { get async { await proxy.jobs.count } }

    @Test func showsAndStoresAResult() async throws {
        let (model, store) = try await makeModel()
        model.category = .dresses
        await model.generate(profilePhoto: nil)
        let entry = try #require(try await store.history().first)
        #expect(model.result == TryOnOutcome(id: "job-1", image: .saved(entry), shopURL: URL(string: page)))
        #expect(try await model.imageData(of: .saved(entry)) == Data("PNG".utf8))
        #expect(model.phase == .idle && model.error == nil)
        #expect(try await store.loadPending() == nil)
        let sent = try #require(await proxy.bodies("submit").first)
        #expect(sent["garmentImage"] == page && sent["category"] == "dresses")
        #expect(sent["modelImage"] == "data:image/jpeg;base64," + Data("me".utf8).base64EncodedString())
        // The proxy only accepts request IDs of this shape.
        #expect(sent["requestId"]?.wholeMatch(of: /[0-9a-f-]{36}/) != nil)
    }

    @Test func usesTheFrontPhotoOfTheProfile() async throws {
        let (model, store) = try await makeModel()
        model.pickedModelPhoto = nil
        let name = try await store.addPhoto(Data("front".utf8), slot: .front)
        await model.generate(profilePhoto: name)
        #expect(await proxy.bodies("submit").first?["modelImage"]?.hasSuffix(Data("front".utf8).base64EncodedString()) == true)
        await model.generate(profilePhoto: "gone.jpg")
        #expect(model.error == .invalidImage)
        #expect(await paid == 1)
    }

    @Test func saysWhatIsMissing() async throws {
        let (model, _) = try await makeModel()
        model.link = "zara.com/dress"
        await model.generate(profilePhoto: nil)
        #expect(model.missingInput == .validLink)
        model.link = " "
        await model.generate(profilePhoto: nil)
        #expect(model.missingInput == .garment)
        model.pickedModelPhoto = nil
        await model.generate(profilePhoto: nil)
        #expect(model.missingInput == .modelPhoto)
        #expect(await proxy.requests.isEmpty)
    }

    @Test func aLinkAndAPhotoReplaceEachOther() async throws {
        let (model, _) = try await makeModel()
        model.garmentPhoto = Data("shirt".utf8)
        #expect(model.link.isEmpty)
        await model.generate(profilePhoto: nil)
        #expect(model.result?.shopURL == nil)
        #expect(await proxy.bodies("submit").first?["garmentImage"]?.hasPrefix("data:image/jpeg;base64,") == true)
        model.link = page
        #expect(model.garmentPhoto == nil)
    }

    @Test func sendsNothingBeforeConsent() async throws {
        let (model, store) = try await makeModel(consent: false)
        await model.generate(profilePhoto: nil)
        #expect(model.asksForConsent)
        #expect(await proxy.requests.isEmpty)
        #expect(await model.acceptConsent())
        #expect(!model.asksForConsent && model.result != nil)
        #expect(try await store.hasConsent())
        try await store.revokeConsent()
        await model.generate(profilePhoto: nil)
        #expect(model.asksForConsent)
    }

    @Test func paysOnceForADoubleTap() async throws {
        let (model, _) = try await makeModel()
        async let first: Void = model.generate(profilePhoto: nil)
        async let second: Void = model.generate(profilePhoto: nil)
        _ = await (first, second)
        #expect(await paid == 1)
    }

    @Test func showsTheRemotePictureWhenItCannotBeStored() async throws {
        let (model, store) = try await makeModel()
        await proxy.script("download", .offline)
        await model.generate(profilePhoto: nil)
        #expect(model.result?.image == .remote(URL(string: FakeProxy.output)!))
        #expect(try await store.history().isEmpty)
        #expect(try await store.loadPending() == nil)
    }

    @Test func findsAPaidJobWhoseAnswerWasLost() async throws {
        let (model, _) = try await makeModel()
        await proxy.setPaysDespiteLostAnswer()
        await proxy.script("submit", .offline)
        await model.generate(profilePhoto: nil)
        #expect(model.result?.id == "job-1")
        #expect(await proxy.count("submit") == 1)
    }

    @Test func reportsAPlainNetworkErrorWhenNothingWasPaid() async throws {
        let (model, store) = try await makeModel()
        await proxy.script("submit", .offline)
        await model.generate(profilePhoto: nil)
        #expect(model.error == .network && !model.hasUnfinished)
        #expect(try await store.loadPending() == nil)
    }

    @Test func keepsAnUnclearJobAndNeverPaysForASecondOne() async throws {
        let (model, store) = try await makeModel()
        await proxy.setPaysDespiteLostAnswer()
        await proxy.script("submit", .offline)
        await proxy.script("find", .offline, .offline, .offline, .offline, .offline)
        await model.generate(profilePhoto: nil)
        #expect(model.error == .unconfirmed && model.hasUnfinished)

        await model.generate(profilePhoto: nil)
        #expect(await paid == 1)
        #expect(model.hasUnfinished)

        // The app was closed; the next start picks the job up again.
        let restarted = TryOnModel(client: makeClient(proxy), store: store)
        await restarted.resume()
        #expect(restarted.result?.id == "job-1" && !restarted.hasUnfinished)
        #expect(restarted.result?.shopURL == URL(string: page))
        #expect(await paid == 1)
    }

    @Test func continuesAfterATimeoutAndForgetsAFailedJob() async throws {
        let (model, store) = try await makeModel()
        await proxy.setResult(.json(#"{"status":"pending"}"#))
        await model.generate(profilePhoto: nil)
        #expect(model.error == .timeout && model.hasUnfinished)
        await proxy.setResult(.json(#"{"status":"failed"}"#))
        await model.resume()
        #expect(model.error == .failed && !model.hasUnfinished)
        #expect(try await store.loadPending() == nil)
    }

    @Test func forgetsARejectedRequest() async throws {
        let (model, store) = try await makeModel()
        await proxy.script("submit", .json(#"{"error":"daily_limit_reached"}"#, status: 429))
        await model.generate(profilePhoto: nil)
        #expect(model.error == .dailyLimit && !model.hasUnfinished)
        #expect(await proxy.count("find") == 0)
        #expect(try await store.loadPending() == nil)
    }

    @Test func resumeForgetsAJobThatNeverReachedTheServer() async throws {
        let (model, store) = try await makeModel()
        try await store.savePending(PendingTryOn(requestID: "lost", jobID: nil, startedAt: Date(), shopURL: nil))
        await model.resume()
        #expect(model.result == nil && model.error == nil && !model.hasUnfinished)
        #expect(try await store.loadPending() == nil)
    }

    @Test(arguments: ["submit", "poll", "download"])
    func cancelLeavesNothingBehind(route: String) async throws {
        let (model, store) = try await makeModel()
        await proxy.script(route, .silence)
        let running = Task { await model.generate(profilePhoto: nil) }
        while await proxy.count(route) == 0 { await Task.yield() }
        #expect(model.phase == .generating && model.isLocked)
        try await model.cancel()
        await running.value
        #expect(model.phase == .idle && model.error == nil && model.result == nil)
        #expect(try await store.loadPending() == nil)
        #expect(try await store.history().isEmpty)

        await model.generate(profilePhoto: nil)
        #expect(model.result != nil)
    }

    @Test func hidesAResultThatWasDeletedFromTheHistory() async throws {
        let (model, store) = try await makeModel()
        await model.generate(profilePhoto: nil)
        await model.dropDeletedResult()
        #expect(model.result != nil)
        try await store.deleteFromHistory(try #require(try await store.history().first))
        await model.dropDeletedResult()
        #expect(model.result == nil)
    }

    @Test func isLockedWithoutAProxy() async throws {
        let (model, _) = try await makeModel(configured: false)
        #expect(model.isLocked)
        await model.resume()
        #expect(await proxy.requests.isEmpty)
    }
}
