import FashionIDCore
import SwiftUI

struct HomeView: View {
    let profile: Profile
    @Binding var tab: AppTab
    @Environment(AppModel.self) private var app

    var body: some View {
        let t = app.strings
        ScrollView {
            VStack(alignment: .leading, spacing: 24) {
                // Not the page title: a title has one line, and names can be long.
                Text(t(.homeGreeting, ["name": profile.details.firstName])).foregroundStyle(.mutedText)
                VStack(alignment: .leading, spacing: 10) {
                    Text(t[.settingsYourFashionId]).font(.subheadline).foregroundStyle(.mutedOnInk)
                    FashionIDText(id: profile.fashionID)
                    FlowLayout {
                        ForEach(profile.details.styleTags, id: \.self) { tag in
                            Text(t.label(tag))
                                .font(.footnote)
                                .foregroundStyle(.ivory)
                                .padding(.horizontal, 10)
                                .padding(.vertical, 5)
                                .overlay { Capsule().strokeBorder(.gold.opacity(0.5)) }
                        }
                    }
                }
                .card(.ink)

                VStack(alignment: .leading, spacing: 12) {
                    header(t[.homeQuickActions])
                    action(t[.homeTryOnLook], icon: "sparkles") { tab = .tryOn }
                    action(t[.homeCheckSize], icon: "ruler") { tab = .size }
                    NavigationLink(value: Route.shareID) { actionLabel(t[.homeShareId], icon: "qrcode") }.buttonStyle(.pressable)
                }

                VStack(alignment: .leading, spacing: 12) {
                    header(t[.homeBodyProfile])
                    BodyProfileCard(profile: profile)
                }
            }
            .padding(20)
        }
        .background(.ivory)
        .navigationTitle(t[.tabMyId])
        .toolbar {
            NavigationLink(value: Route.settings) { Label(t[.settingsTitle], systemImage: "gearshape") }
        }
    }

    private func header(_ title: String) -> some View {
        Text(title).font(.title3.weight(.semibold)).accessibilityAddTraits(.isHeader)
    }

    private func action(_ title: String, icon: String, perform: @escaping () -> Void) -> some View {
        Button(action: perform) { actionLabel(title, icon: icon) }.buttonStyle(.pressable)
    }

    private func actionLabel(_ title: String, icon: String) -> some View {
        HStack(spacing: 14) {
            Image(systemName: icon).foregroundStyle(.goldText).frame(width: 28)
            Text(title).fontWeight(.medium)
            Spacer()
            Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.mutedText)
        }
        .card()
        .contentShape(.rect)
    }
}

private struct BodyProfileCard: View {
    let profile: Profile
    @Environment(AppModel.self) private var app

    var body: some View {
        let t = app.strings
        let details = profile.details
        VStack(spacing: 14) {
            row(t[.measBust], formatMeasurement(details.bust, details.unit))
            row(t[.measWaist], formatMeasurement(details.waist, details.unit))
            row(t[.measHips], formatMeasurement(details.hips, details.unit))
            if let height = details.height { row(t[.measHeight], formatMeasurement(height, details.unit)) }
            if let shoulders = details.shoulderWidth { row(t[.measShoulder], formatMeasurement(shoulders, details.unit)) }
            if let arms = details.armLength { row(t[.measArmLength], formatMeasurement(arms, details.unit)) }
            row(t[.measBodyRatio], t.label(details.bodyRatio))
            Divider()
            NavigationLink(value: Route.managePhotos) {
                HStack {
                    row(t[.homePhotos], t(.homeUploaded, ["n": profile.photos.count]))
                    Image(systemName: "chevron.forward").font(.footnote.weight(.semibold)).foregroundStyle(.mutedText)
                }
                .contentShape(.rect)
            }
            .buttonStyle(.pressable)
        }
        .card()
    }

    private func row(_ title: String, _ value: String) -> some View {
        LabeledContent(title) { Text(value).fontWeight(.medium).monospacedDigit().foregroundStyle(.ink) }.foregroundStyle(.mutedText)
    }
}

struct ShareIDView: View {
    let fashionID: String
    @Environment(AppModel.self) private var app

    var body: some View {
        let t = app.strings
        ScrollView {
            VStack(spacing: 24) {
                if let code = QRCode.image(for: fashionID) {
                    Image(uiImage: code)
                        .interpolation(.none)
                        .resizable()
                        .scaledToFit()
                        .frame(maxWidth: 240)
                        .padding(20)
                        .background(.white, in: .rect(cornerRadius: 20))
                        .accessibilityLabel(fashionID)
                }
                FashionIDText(id: fashionID)
                Text(t[.shareSubtitle]).multilineTextAlignment(.center).foregroundStyle(.mutedOnInk)
                ShareLink(item: t(.shareMessage, ["id": fashionID])) {
                    Label(t[.shareButton], systemImage: "square.and.arrow.up")
                }
                .buttonStyle(.mainOnInk)
            }
            .padding(24)
            .frame(maxWidth: .infinity)
        }
        .background(.ink)
        .navigationTitle(t[.homeShareId])
        .navigationBarTitleDisplayMode(.inline)
        .toolbarColorScheme(.dark, for: .navigationBar)
        .toolbarBackground(.ink, for: .navigationBar)
        .toolbarBackground(.visible, for: .navigationBar)
    }
}

struct ManagePhotosView: View {
    @Environment(AppModel.self) private var app
    @State private var problem: String?

    var body: some View {
        let t = app.strings
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text(t[.photosManageSubtitle]).foregroundStyle(.mutedText)
                HStack(alignment: .top, spacing: 12) {
                    ForEach(PhotoSlot.allCases, id: \.self) { slot in
                        PhotoSlotView(slot: slot, photo: app.photoURL(slot).map(ImageSource.file)) {
                            try await app.setPhoto($0, for: slot)
                        } onRemove: {
                            do { try await app.setPhoto(nil, for: slot) } catch { problem = t[.commonError] }
                        }
                    }
                }
                PhotoTips()
            }
            .padding(20)
        }
        .background(.ivory)
        .navigationTitle(t[.settingsManagePhotos])
        .navigationBarTitleDisplayMode(.inline)
        .notice($problem, close: t[.commonClose])
    }
}
