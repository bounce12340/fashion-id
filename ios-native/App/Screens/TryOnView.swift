import FashionIDCore
import SwiftUI

struct TryOnView: View {
    let profile: Profile

    @Environment(AppModel.self) private var app
    @FocusState private var isLinkFocused: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var problem: String?

    private static let top = "top"

    var body: some View {
        ScrollViewReader { scroller in
            page
                // The button is at the end of the page, but progress and result are at its start.
                .onChange(of: isGenerating) { if isGenerating { scrollToTop(scroller) } }
                .onChange(of: hasResult) { scrollToTop(scroller) }
        }
        .sensoryFeedback(trigger: hasResult, Self.resultFeedback)
        .sensoryFeedback(trigger: app.tryOn.error, Self.errorFeedback)
    }

    private var isGenerating: Bool { app.tryOn.phase == .generating }
    private var hasResult: Bool { app.tryOn.result != nil }

    private static func resultFeedback(_ old: Bool, _ hasResult: Bool) -> SensoryFeedback? { hasResult ? .success : nil }

    private static func errorFeedback(_ old: TryOnError.Code?, _ new: TryOnError.Code?) -> SensoryFeedback? {
        new == nil ? nil : .error
    }

    private func scrollToTop(_ scroller: ScrollViewProxy) {
        withAnimation(reduceMotion ? nil : .move) { scroller.scrollTo(Self.top, anchor: .top) }
    }

    private var page: some View {
        let t = app.strings
        @Bindable var tryOn = app.tryOn
        return ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text(t[.tryonSubtitle]).foregroundStyle(.mutedText).id(Self.top)
                if !tryOn.isConfigured { message(t[.tryonUnavailableTitle], t[.tryonErrNotConfigured], icon: "info.circle") }
                status
                if let result = tryOn.result {
                    TryOnResultView(outcome: result).transition(.settle)
                    Button(t[.tryonTryAnother]) { tryOn.startOver() }.buttonStyle(.main).disabled(tryOn.phase != .idle)
                } else {
                    input
                    Button(t[tryOn.phase == .generating ? .tryonGenerating : .tryonGenerate]) {
                        isLinkFocused = false
                        Task { await tryOn.generate(profilePhoto: profile.photos[.front]) }
                    }
                    .buttonStyle(.main)
                    .disabled(tryOn.isLocked || tryOn.hasUnfinished)
                    howItWorks
                }
            }
            .padding(20)
            .animation(.appear, value: tryOn.phase)
            .animation(.appear, value: tryOn.result)
        }
        .scrollDismissesKeyboard(.interactively)
        .background(.ivory)
        .navigationTitle(t[.tryonTitle])
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                NavigationLink(value: Route.history) { Label(t[.historyLabel], systemImage: "clock.arrow.circlepath") }
            }
            ToolbarItemGroup(placement: .keyboard) {
                Spacer()
                Button(t[.commonDone]) { isLinkFocused = false }
            }
        }
        // The picture may have been deleted on the history screen.
        .onAppear { Task { await tryOn.dropDeletedResult() } }
        .sheet(isPresented: $tryOn.asksForConsent) { ConsentView() }
        .alert(missingTitle, isPresented: $tryOn.missingInput.isPresent()) {
            Button(t[.commonClose], role: .cancel) {}
        } message: {
            Text(missingMessage)
        }
        .notice($problem, close: t[.commonClose])
    }

    // MARK: Input

    @ViewBuilder
    private var input: some View {
        let t = app.strings
        @Bindable var tryOn = app.tryOn
        VStack(alignment: .leading, spacing: 20) {
            field(t[.tryonModelPhoto]) {
                PhotoPickerButton { tryOn.pickedModelPhoto = $0 } label: { isLoading in
                    PhotoArea(
                        photo: tryOn.pickedModelPhoto.map(ImageSource.data) ?? app.photoURL(.front).map(ImageSource.file),
                        isLoading: isLoading, title: t[.tryonAddModelPhoto], icon: "person.crop.rectangle.badge.plus", height: 260
                    )
                }
                .buttonStyle(.pressable)
            }
            field(t[.tryonClothingItem]) {
                TextField(t[.tryonUrlPlaceholder], text: $tryOn.link)
                    .keyboardType(.URL)
                    .textContentType(.URL)
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .submitLabel(.done)
                    .focused($isLinkFocused)
                    .padding(14)
                    .background(.white, in: .rect(cornerRadius: 12))
                    .overlay { RoundedRectangle(cornerRadius: 12).strokeBorder(.mutedOnInk) }
                    .accessibilityIdentifier("garment-link")
                Text(t[.tryonOr]).font(.footnote).foregroundStyle(.mutedText).frame(maxWidth: .infinity)
                PhotoPickerButton { tryOn.garmentPhoto = $0 } label: { isLoading in
                    PhotoArea(
                        photo: tryOn.garmentPhoto.map(ImageSource.data), isLoading: isLoading,
                        title: t[.tryonUploadGarment], icon: "tshirt", height: tryOn.garmentPhoto == nil ? 96 : 200
                    )
                }
                .buttonStyle(.pressable)
            }
            field(t[.tryonCategory]) {
                FlowLayout {
                    ForEach(GarmentCategory.allCases, id: \.self) { category in
                        Chip(title: t.label(category), isOn: tryOn.category == category) { tryOn.category = category }
                    }
                }
            }
        }
        .disabled(tryOn.isLocked)
    }

    private func field(_ title: String, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(title).font(.headline).accessibilityAddTraits(.isHeader)
            content()
        }
    }

    private var howItWorks: some View {
        VStack(alignment: .leading, spacing: 10) {
            Text(app.strings[.tryonHowItWorks]).font(.headline).foregroundStyle(.ink)
            ForEach([L10nKey.tryonHow1, .tryonHow2, .tryonHow3], id: \.self) { Text(app.strings[$0]) }
        }
        .font(.subheadline)
        .foregroundStyle(.mutedText)
        .card()
    }

    // MARK: Progress and problems

    @ViewBuilder
    private var status: some View {
        let t = app.strings
        let tryOn = app.tryOn
        if tryOn.phase != .idle {
            VStack(spacing: 12) {
                ProgressView()
                Text(t[tryOn.phase == .resuming ? .tryonResuming : .tryonGenerating]).font(.headline)
                Text(t[.tryonLoadingNote]).font(.subheadline).foregroundStyle(.mutedText)
                Button(t[.commonCancel], action: cancel).padding(8)
            }
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity)
            .card()
            .transition(.settle)
        } else if tryOn.hasUnfinished {
            VStack(alignment: .leading, spacing: 12) {
                message(t[.tryonPendingTitle], tryOn.error.map(t.message) ?? t[.tryonPendingMsg], icon: "hourglass")
                Button(t[.tryonPendingContinue]) { Task { await tryOn.resume() } }.buttonStyle(.main)
                Button(t[.tryonPendingDiscard], role: .destructive, action: cancel).frame(maxWidth: .infinity)
            }
        } else if let error = tryOn.error {
            message(t[.tryonFailedTitle], t.message(error), icon: "exclamationmark.triangle")
        }
    }

    private func message(_ title: String, _ text: String, icon: String) -> some View {
        Label {
            VStack(alignment: .leading, spacing: 4) {
                Text(title).font(.headline)
                Text(text).font(.subheadline).foregroundStyle(.mutedText)
            }
        } icon: {
            Image(systemName: icon).foregroundStyle(.goldText)
        }
        .card()
        .accessibilityElement(children: .combine)
    }

    private func cancel() {
        Task {
            do { try await app.tryOn.cancel() } catch { problem = app.strings[.commonError] }
        }
    }

    private var missingTitle: String {
        switch app.tryOn.missingInput {
        case .modelPhoto: app.strings[.tryonNoModelPhoto]
        case .garment: app.strings[.tryonAddClothing]
        case .validLink, nil: app.strings[.tryonInvalidUrl]
        }
    }

    private var missingMessage: String {
        switch app.tryOn.missingInput {
        case .modelPhoto: app.strings[.tryonNoModelPhotoMsg]
        case .garment: app.strings[.tryonAddClothingMsg]
        case .validLink, nil: app.strings[.tryonInvalidUrlMsg]
        }
    }
}

/// A frame to tap for choosing a photo, or the chosen photo.
private struct PhotoArea: View {
    let photo: ImageSource?
    let isLoading: Bool
    let title: String
    let icon: String
    let height: CGFloat

    var body: some View {
        ZStack {
            if let photo {
                LocalImage(source: photo, maxPixel: 1000, contentMode: .fit)
            } else {
                Color.white
                Label(title, systemImage: icon).foregroundStyle(.goldText).padding()
            }
            if isLoading { ProgressView().padding(12).background(.white.opacity(0.9), in: .circle) }
        }
        .frame(maxWidth: .infinity)
        .frame(height: height)
        .animation(.appear, value: height)
        .clipShape(.rect(cornerRadius: 16))
        .overlay {
            RoundedRectangle(cornerRadius: 16)
                .strokeBorder(.mutedOnInk, style: StrokeStyle(lineWidth: 1, dash: photo == nil ? [5, 4] : []))
        }
        .contentShape(.rect)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title)
    }
}

/// Asked before the first photo leaves the device.
private struct ConsentView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var problem: String?

    var body: some View {
        let t = app.strings
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: 20) {
                    Text(t[.tryonConsentBody])
                    if let privacy = app.config.privacyPolicy { Link(t[.settingsPrivacy], destination: privacy) }
                }
                .frame(maxWidth: .infinity, alignment: .leading)
                .padding(20)
            }
            .safeAreaInset(edge: .bottom) {
                VStack(spacing: 8) {
                    // The try-on goes on after this sheet has closed.
                    Button(t[.tryonConsentAgree]) {
                        Task { if await !app.tryOn.acceptConsent() { problem = t[.commonError] } }
                    }
                    .buttonStyle(.main)
                    Button(t[.tryonConsentDecline]) { dismiss() }.frame(minHeight: 44)
                }
                .padding(.horizontal, 20)
                .padding(.vertical, 8)
                .background(.ivory)
            }
            .background(.ivory)
            .navigationTitle(t[.tryonConsentTitle])
            .navigationBarTitleDisplayMode(.inline)
            .notice($problem, close: t[.commonClose])
        }
    }
}
