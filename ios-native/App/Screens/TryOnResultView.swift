import FashionIDCore
import SwiftUI

/// The generated picture with everything that can be done with it. Used for a new result and in the history.
struct TryOnResultView: View {
    let outcome: TryOnOutcome

    @Environment(AppModel.self) private var app
    @Environment(\.openURL) private var openURL
    @State private var picture: (data: Data, image: UIImage)?
    @State private var hasFailed = false
    @State private var isSaving = false
    @State private var isReporting = false
    @State private var needsPermission = false
    @State private var notice: String?

    var body: some View {
        let t = app.strings
        VStack(alignment: .leading, spacing: 16) {
            pictureArea
            Text(t[.tryonAiNote]).font(.footnote).foregroundStyle(.mutedText)
            if case .remote = outcome.image { ProblemText(t[.tryonNotInHistory]) }
            if let picture {
                HStack(spacing: 12) {
                    Button { save(picture.data) } label: { Label(t[.tryonSave], systemImage: "square.and.arrow.down") }
                        .disabled(isSaving)
                    ShareLink(
                        item: SharedPicture(data: picture.data),
                        preview: SharePreview(t[.tryonResult], image: Image(uiImage: picture.image))
                    ) {
                        Label(t[.tryonShare], systemImage: "square.and.arrow.up")
                    }
                }
                .buttonStyle(MainButtonStyle(background: .white, foreground: .ink))
            }
            if let shop = outcome.shopURL {
                Button { openURL(shop) { if !$0 { notice = t[.commonLinkFailed] } } } label: {
                    Label(t[.tryonShop], systemImage: "bag")
                }
                .buttonStyle(MainButtonStyle(background: .white, foreground: .ink))
            }
            Button { isReporting = true } label: { Label(t[.reportButton], systemImage: "flag") }
                .font(.subheadline)
                .frame(maxWidth: .infinity, minHeight: 44)
        }
        .task(id: outcome) { await load() }
        .sheet(isPresented: $isReporting) { ReportView(jobID: outcome.id) }
        .alert(t[.tryonPermissionNeeded], isPresented: $needsPermission) {
            Button(t[.commonOpenSettings]) {
                if let settings = URL(string: UIApplication.openSettingsURLString) { openURL(settings) }
            }
            Button(t[.commonCancel], role: .cancel) {}
        } message: {
            Text(t[.tryonPermissionMsg])
        }
        .notice($notice, close: t[.commonClose])
    }

    private var pictureArea: some View {
        let t = app.strings
        return ZStack {
            if let picture {
                Image(uiImage: picture.image)
                    .resizable()
                    .scaledToFit()
                    .accessibilityLabel("\(t[.tryonResult]), \(t[.tryonAiLabel])")
                    .accessibilityIdentifier("try-on-result")
            } else {
                Color.hairline.aspectRatio(3 / 4, contentMode: .fit)
                if hasFailed {
                    VStack(spacing: 12) {
                        Text(t[.tryonImageFailed]).foregroundStyle(.mutedText)
                        Button(t[.commonRetry]) { Task { await load() } }
                    }
                } else {
                    ProgressView()
                }
            }
        }
        .frame(maxWidth: .infinity)
        .overlay(alignment: .topLeading) {
            Label(t[.tryonAiLabel], systemImage: "sparkles")
                .font(.caption.weight(.semibold))
                .foregroundStyle(.ivory)
                .padding(.horizontal, 10)
                .padding(.vertical, 6)
                .background(.ink.opacity(0.85), in: .capsule)
                .padding(12)
                .accessibilityHidden(true)
        }
        .clipShape(.rect(cornerRadius: 16))
    }

    private func load() async {
        hasFailed = false
        picture = nil
        do {
            let data = try await app.tryOn.imageData(of: outcome.image)
            picture = (data, try await ImageProcessing.preview(of: .data(data), maxPixel: 1600))
        } catch {
            hasFailed = !Task.isCancelled
        }
    }

    private func save(_ data: Data) {
        isSaving = true
        Task {
            defer { isSaving = false }
            do {
                try await PhotoLibrary.save(data)
                notice = app.strings[.tryonSaved]
            } catch is PhotoLibrary.NotAllowed {
                needsPermission = true
            } catch {
                notice = app.strings[.tryonSaveFailed]
            }
        }
    }
}

/// Required for AI-generated content: a way to report a picture without leaving the app.
private struct ReportView: View {
    let jobID: String

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var reason = ReportReason.inappropriate
    @State private var comment = ""
    @State private var isSending = false
    @State private var isDone = false
    @State private var problem: String?

    var body: some View {
        let t = app.strings
        NavigationStack {
            Form {
                Section {
                    Picker(t[.reportTitle], selection: $reason) {
                        ForEach(ReportReason.allCases, id: \.self) { Text(t.label($0)).tag($0) }
                    }
                    .pickerStyle(.inline)
                    .labelsHidden()
                }
                Section {
                    TextField(t[.reportComment], text: $comment, axis: .vertical).lineLimit(3...8)
                } footer: {
                    Text(t[.reportIntro])
                }
                Button(t[isSending ? .reportSending : .reportSubmit], action: send)
                    .buttonStyle(.main)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
            }
            .ivoryForm()
            .scrollDismissesKeyboard(.interactively)
            .disabled(isSending)
            .navigationTitle(t[.reportTitle])
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(t[.commonCancel]) { dismiss() } }
            }
            .alert(t[.reportDone], isPresented: $isDone) { Button(t[.commonClose]) { dismiss() } }
            .notice($problem, close: t[.commonClose])
        }
    }

    private func send() {
        isSending = true
        Task {
            defer { isSending = false }
            do {
                try await app.tryOn.report(TryOnReport(id: jobID, reason: reason, comment: comment))
                isDone = true
            } catch {
                problem = app.strings[.reportFailed]
            }
        }
    }
}
