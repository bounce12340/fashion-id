import Foundation
import Testing
@testable import FashionIDCore

struct TryOnClientTests {
    private let proxy = FakeProxy()
    private let submission = TryOnClient.Submission(
        requestId: "request-1", modelImage: "data:image/jpeg;base64,AAAA", garmentImage: "https://shop.example.com/a.jpg", category: .tops
    )

    @Test func submitsAndPolls() async throws {
        await proxy.script("poll", .json(#"{"status":"pending"}"#), .json(#"{"status":"pending"}"#))
        let client = makeClient(proxy)
        let id = try await client.submit(submission)
        #expect(try await client.waitForResult(id, checkNow: false).absoluteString == FakeProxy.output)
        #expect(await proxy.count("poll") == 3)
        #expect(await proxy.bodies("submit") == [[
            "requestId": "request-1", "modelImage": "data:image/jpeg;base64,AAAA",
            "garmentImage": "https://shop.example.com/a.jpg", "category": "tops",
        ]])
        for request in await proxy.requests { #expect(request.value(forHTTPHeaderField: "Authorization") == nil) }
    }

    @Test func neverRetriesAPaidRequest() async {
        await proxy.script("submit", .json(#"{"error":"rate_limited"}"#, status: 429), .offline)
        let client = makeClient(proxy)
        #expect(await tryOnError { try await client.submit(submission) } == .rateLimited)
        #expect(await tryOnError { try await client.submit(submission) } == .unconfirmed)
        #expect(await proxy.count("submit") == 2)
    }

    @Test func believesTheProxyButNotItsHostingPlatform() async {
        await proxy.script("submit", .json("<html>", status: 502), .json("{}"), .json("[]"), .json(#"{"error":"out_of_credits"}"#, status: 503))
        let client = makeClient(proxy)
        for _ in 0..<3 { #expect(await tryOnError { try await client.submit(submission) } == .unconfirmed) }
        #expect(await tryOnError { try await client.submit(submission) } == .server)
    }

    @Test func waitsUntilTheServerKnowsTheJob() async throws {
        await proxy.script("find", .offline, .json(#"{"status":"pending"}"#), .json(#"{"status":"accepted","id":"job-1"}"#))
        #expect(try await makeClient(proxy).findSubmission("request-1") == "job-1")
    }

    @Test func believesUnknownOnlyWhenItHearsItTwiceInARow() async throws {
        let unknown = FakeProxy.Reply.json(#"{"error":"unknown_submission"}"#, status: 404)
        await proxy.script("find", unknown, .offline, unknown, unknown)
        #expect(try await makeClient(proxy).findSubmission("request-1") == nil)
        #expect(await proxy.count("find") == 4)
        await proxy.script("find", unknown, .json(#"{"status":"accepted","id":"job-1"}"#))
        #expect(try await makeClient(proxy).findSubmission("request-1") == "job-1")
    }

    @Test func staysUnconfirmedWithoutAClearAnswer() async {
        for _ in 0..<5 { await proxy.script("find", .json(#"{"error":"not_found"}"#, status: 404)) }
        #expect(await tryOnError { try await makeClient(proxy).findSubmission("request-1") } == .unconfirmed)
        #expect(await proxy.count("find") == 5)
    }

    @Test func toleratesAFewLostStatusChecks() async throws {
        await proxy.script("poll", .offline, .json(#"{"error":"upstream_error"}"#, status: 502), .offline)
        #expect(try await makeClient(proxy).waitForResult("j", checkNow: true).absoluteString == FakeProxy.output)
        await proxy.script("poll", .offline, .offline, .offline, .offline)
        #expect(await tryOnError { try await makeClient(proxy).waitForResult("j", checkNow: true) } == .network)
        await proxy.script("poll", .json(#"{"error":"not_found"}"#, status: 404))
        #expect(await tryOnError { try await makeClient(proxy).waitForResult("j", checkNow: true) } == .server)
    }

    @Test(arguments: [
        (#"{"status":"failed","error":"no pose"}"#, TryOnError.Code.failed),
        (#"{"status":"completed","output":[]}"#, .invalidResponse), (#"{"status":"completed"}"#, .invalidResponse),
        (#"{"status":"completed","output":["http://cdn.example.com/a.png"]}"#, .invalidResponse),
        (#"{"status":"completed","output":[42]}"#, .invalidResponse), (#"{"status":"weird"}"#, .invalidResponse),
    ])
    func guardsAgainstBadResults(body: String, code: TryOnError.Code) async {
        await proxy.setResult(.json(body))
        #expect(await tryOnError { try await makeClient(proxy).waitForResult("j", checkNow: true) } == code)
    }

    @Test func givesUpAfterTheTimeLimit() async {
        await proxy.setResult(.json(#"{"status":"pending"}"#))
        let clock = FakeClock()
        #expect(await tryOnError { try await makeClient(proxy, clock: clock).waitForResult("j", checkNow: false) } == .timeout)
        #expect(clock.date.timeIntervalSince1970 == 183)
    }

    @Test func checksOnceMoreAfterThePhoneSlept() async throws {
        let clock = FakeClock()
        clock.extraPerPause = 600
        await proxy.script("poll", .json(#"{"status":"pending"}"#), .offline)
        #expect(try await makeClient(proxy, clock: clock).waitForResult("j", checkNow: true).absoluteString == FakeProxy.output)
    }

    @Test func limitsEveryRequest() async throws {
        await proxy.script("submit", .silence)
        await proxy.script("poll", .silence)
        var impatient = makeClient(proxy)
        impatient.timing.submitLimit = .milliseconds(20)
        impatient.timing.requestLimit = .milliseconds(20)
        let client = impatient
        #expect(await tryOnError { try await client.submit(submission) } == .unconfirmed)
        #expect(try await client.waitForResult("j", checkNow: true).absoluteString == FakeProxy.output)
    }

    @Test func stopsWhenCancelled() async {
        await proxy.setResult(.silence)
        let task = Task { [proxy] in try await makeClient(proxy).waitForResult("j", checkNow: true) }
        while await proxy.count("poll") == 0 { await Task.yield() }
        task.cancel()
        #expect(await tryOnError { try await task.value } == .cancelled)
    }

    @Test func sendsReportsOnce() async throws {
        await proxy.script("report", .json(#"{"ok":true}"#, status: 202), .json(#"{"error":"invalid_report"}"#, status: 400))
        let client = makeClient(proxy)
        try await client.report(TryOnReport(id: "j", reason: .wrongBody, comment: "  odd hands "))
        #expect(await proxy.bodies("report") == [["id": "j", "reason": "wrong_body", "comment": "odd hands"]])
        #expect(await tryOnError { try await client.report(TryOnReport(id: "j", reason: .other, comment: "")) } == .server)
        #expect(await proxy.count("report") == 2)
    }

    @Test func doesNothingWithoutAProxy() async {
        #expect(await tryOnError { try await makeClient(proxy, configured: false).submit(submission) } == .notConfigured)
        #expect(await proxy.requests.isEmpty)
    }
}
