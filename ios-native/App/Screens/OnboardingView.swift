import FashionIDCore
import SwiftUI

/// Welcome, measurements, photos. What was entered survives going back and forth.
struct OnboardingView: View {
    private enum Step: Hashable {
        case measurements
        case photos(ProfileDraft)
    }

    @Environment(AppModel.self) private var app
    @State private var path: [Step] = []
    @State private var form = ProfileForm()
    @State private var photos: [PhotoSlot: Data] = [:]

    var body: some View {
        NavigationStack(path: $path) {
            WelcomeView { path.append(.measurements) }
                .toolbar(.hidden, for: .navigationBar)
                .navigationDestination(for: Step.self) { step in
                    switch step {
                    case .measurements:
                        ProfileFormView(form: $form, step: app.strings[.measStep], subtitle: app.strings[.measSubtitle], submitTitle: app.strings[.measContinue]) {
                            path.append(.photos($0))
                        }
                        .navigationTitle(app.strings[.measTitle])
                    case .photos(let draft): OnboardingPhotosView(draft: draft, photos: $photos)
                    }
                }
        }
        // Light status bar text on the black welcome page only. Set here, because it applies to the whole stack.
        .preferredColorScheme(path.isEmpty ? .dark : .light)
    }
}

private struct WelcomeView: View {
    let onStart: () -> Void
    @Environment(AppModel.self) private var app

    var body: some View {
        let t = app.strings
        GeometryReader { area in
            ScrollView {
                VStack(spacing: 20) {
                    DressFormArtwork().frame(height: max(220, area.size.height * 0.45))
                    Text(verbatim: "Fashion ID")
                        .font(.subheadline.weight(.semibold))
                        .tracking(2)
                        .foregroundStyle(.gold)
                    Text(t[.welcomeTagline]).font(.system(.largeTitle, design: .serif, weight: .semibold)).foregroundStyle(.ivory)
                    Text(t[.welcomeSubtitle]).foregroundStyle(.mutedOnInk)
                    Spacer(minLength: 0)
                    Button(t[.welcomeButton], action: onStart).buttonStyle(.mainOnInk)
                }
                .multilineTextAlignment(.center)
                .padding(24)
                .frame(maxWidth: .infinity, minHeight: area.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(.ink)
    }
}

private struct OnboardingPhotosView: View {
    let draft: ProfileDraft
    @Binding var photos: [PhotoSlot: Data]

    @Environment(AppModel.self) private var app
    @State private var isCreating = false
    @State private var problem: String?

    var body: some View {
        let t = app.strings
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text(t[.photosStep]).font(.subheadline.weight(.semibold)).foregroundStyle(.goldText)
                Text(t[.photosSubtitle]).foregroundStyle(.mutedText)
                HStack(alignment: .top, spacing: 12) {
                    ForEach(PhotoSlot.allCases, id: \.self) { slot in
                        PhotoSlotView(slot: slot, photo: photos[slot].map(ImageSource.data)) { photos[slot] = $0 } onRemove: {
                            photos[slot] = nil
                        }
                    }
                }
                PhotoTips()
            }
            .padding(20)
        }
        .safeAreaInset(edge: .bottom) {
            Button {
                Task { await create() }
            } label: {
                Text(t[isCreating ? .photosCreating : photos.isEmpty ? .photosSkip : .photosCreate])
            }
            .buttonStyle(.main)
            .padding(.horizontal, 20)
            .padding(.vertical, 12)
            .background(.ivory)
        }
        .disabled(isCreating)
        .background(.ivory)
        .navigationTitle(t[.photosTitle])
        .navigationBarBackButtonHidden(isCreating)
        .notice($problem, close: t[.commonClose])
    }

    private func create() async {
        isCreating = true
        defer { isCreating = false }
        do {
            try await app.createProfile(draft, photos: photos)
        } catch AppModel.CreationError.profileExists {
            problem = app.strings[.createdExists]
        } catch {
            problem = app.strings[.createdFailed]
        }
    }
}

struct PhotoTips: View {
    @Environment(AppModel.self) private var app

    var body: some View {
        let t = app.strings
        VStack(alignment: .leading, spacing: 10) {
            Text(t[.photosGuideTitle]).font(.headline)
            ForEach([L10nKey.photosGuide1, .photosGuide2, .photosGuide3], id: \.self) { tip in
                Label(t[tip], systemImage: "checkmark").foregroundStyle(.ink, .goldText)
            }
        }
        .font(.subheadline)
        .card()
    }
}

struct ProfileCreatedView: View {
    let profile: Profile
    @Environment(AppModel.self) private var app
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @State private var hasAppeared = false

    var body: some View {
        let t = app.strings
        GeometryReader { area in
            ScrollView {
                VStack(spacing: 20) {
                    Image(systemName: "checkmark.seal.fill").font(.system(size: 52)).foregroundStyle(.gold).accessibilityHidden(true)
                        .symbolEffect(.bounce, value: hasAppeared && !reduceMotion)
                    Text(t(.createdCongrats, ["name": profile.details.firstName])).foregroundStyle(.gold)
                    Text(t[.createdTitle]).font(.system(.largeTitle, design: .serif, weight: .semibold)).foregroundStyle(.ivory)
                    FashionIDText(id: profile.fashionID)
                    Text(t[.createdSub]).font(.footnote).foregroundStyle(.mutedOnInk)
                    Text(t[.createdDescription]).foregroundStyle(.mutedOnInk)
                    Button(t[.createdStart]) { app.finishOnboarding() }.buttonStyle(.mainOnInk).padding(.top, 12)
                }
                .multilineTextAlignment(.center)
                .padding(24)
                .frame(maxWidth: .infinity, minHeight: area.size.height)
            }
            .scrollBounceBehavior(.basedOnSize)
        }
        .background(.ink)
        .preferredColorScheme(.dark)
        .sensoryFeedback(.success, trigger: hasAppeared)
        .onAppear { hasAppeared = true }
    }
}

/// The ID in large letters, for black backgrounds.
struct FashionIDText: View {
    let id: String

    var body: some View {
        Text(id)
            .font(.system(.title, design: .monospaced, weight: .semibold))
            .foregroundStyle(.gold)
            .minimumScaleFactor(0.5)
            .lineLimit(1)
            // Letter by letter; the ID is not a word.
            .speechSpellsOutCharacters()
            .accessibilityIdentifier("fashion-id")
    }
}
