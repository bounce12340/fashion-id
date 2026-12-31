import FashionIDCore
import SwiftUI

struct SettingsView: View {
    let profile: Profile

    @Environment(AppModel.self) private var app
    @State private var isEditing = false
    @State private var isDeleting = false
    @State private var isWithdrawing = false
    @State private var wasCopied = false
    @State private var copies = 0
    @State private var hasConsent: Bool?
    @State private var problem: String?

    var body: some View {
        let t = app.strings
        Form {
            Section(t[.settingsYourFashionId]) {
                LabeledContent {
                    Button(t[wasCopied ? .settingsCopied : .settingsCopyId]) {
                        UIPasteboard.general.string = profile.fashionID
                        wasCopied = true
                        copies += 1
                    }
                    .contentTransition(.opacity)
                    .animation(.recolor, value: wasCopied)
                    .sensoryFeedback(.success, trigger: copies)
                } label: {
                    Text(profile.fashionID).font(.body.monospaced()).speechSpellsOutCharacters()
                }
            }

            Section(t[.settingsAccount]) {
                Button { isEditing = true } label: { rowLabel(t[.settingsEditMeasurements], icon: "figure.stand") }
                NavigationLink(value: Route.managePhotos) { rowLabel(t[.settingsManagePhotos], icon: "photo.on.rectangle") }
                NavigationLink(value: Route.history) { rowLabel(t[.historyLabel], icon: "clock.arrow.circlepath") }
                NavigationLink(value: Route.sizeCharts) { rowLabel(t[.chartsLabel], icon: "tablecells") }
                ShareLink(item: ProfileExport(profile: profile), preview: SharePreview("fashion-id.json")) {
                    rowLabel(t[.settingsExportData], icon: "square.and.arrow.up")
                }
            }

            Section(t[.settingsPreferences]) {
                Picker(t[.settingsLanguage], selection: Binding { app.strings.language } set: { app.setLanguage($0) }) {
                    ForEach(AppLanguage.allCases) { Text(verbatim: $0.nativeName).tag($0) }
                }
                LabeledContent(t[.settingsMeasurementUnits], value: t.label(profile.details.unit))
                if let hasConsent {
                    LabeledContent(t[.settingsTryonConsent], value: t[hasConsent ? .settingsConsentGranted : .settingsConsentNotGranted])
                    if hasConsent { Button(t[.settingsConsentRevoke], role: .destructive) { isWithdrawing = true } }
                }
            }

            Section(t[.settingsAbout]) {
                if let privacy = app.config.privacyPolicy { Link(t[.settingsPrivacy], destination: privacy) }
                if let terms = app.config.terms { Link(t[.settingsTerms], destination: terms) }
                LabeledContent(t[.settingsVersion], value: app.config.version)
            }

            Section {
                Button(t[.settingsDeleteAccount], role: .destructive) { isDeleting = true }
            } footer: {
                Text(t[.settingsDataNote])
            }
        }
        .ivoryForm()
        .navigationTitle(t[.settingsTitle])
        .navigationBarTitleDisplayMode(.inline)
        .task { hasConsent = try? await app.store.hasConsent() }
        .task(id: copies) {
            guard wasCopied, (try? await Task.sleep(for: .seconds(2))) != nil else { return }
            wasCopied = false
        }
        .sheet(isPresented: $isEditing) { EditProfileView(profile: profile) }
        .alert(t[.settingsConsentRevokeTitle], isPresented: $isWithdrawing) {
            Button(t[.settingsConsentRevoke], role: .destructive) { Task { await withdrawConsent() } }
            Button(t[.commonCancel], role: .cancel) {}
        } message: {
            Text(t[.settingsConsentRevokeMsg])
        }
        .deleteAccountConfirmation(isPresented: $isDeleting, problem: $problem)
    }

    private func rowLabel(_ title: String, icon: String) -> some View {
        Label { Text(title).foregroundStyle(.ink) } icon: { Image(systemName: icon).foregroundStyle(.goldText) }
    }

    private func withdrawConsent() async {
        do {
            try await app.store.revokeConsent()
            withAnimation(.appear) { hasConsent = false }
        } catch {
            problem = app.strings[.commonError]
        }
    }
}

extension View {
    /// Asks before deleting all data, and shows `problem` when that or something else fails.
    func deleteAccountConfirmation(isPresented: Binding<Bool>, problem: Binding<String?>) -> some View {
        modifier(DeleteAccountConfirmation(isPresented: isPresented, problem: problem))
    }
}

private struct DeleteAccountConfirmation: ViewModifier {
    @Binding var isPresented: Bool
    @Binding var problem: String?
    @Environment(AppModel.self) private var app

    func body(content: Content) -> some View {
        let t = app.strings
        content
            .alert(t[.settingsDeleteAccount], isPresented: $isPresented) {
                Button(t[.settingsDeleteConfirm], role: .destructive) {
                    Task {
                        do { try await app.deleteAccount() } catch { problem = t[.commonError] }
                    }
                }
                Button(t[.commonCancel], role: .cancel) {}
            } message: {
                Text(t[.settingsDeleteMessage])
            }
            .notice($problem, close: t[.commonClose])
    }
}

private struct EditProfileView: View {
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var form: ProfileForm
    @State private var problem: String?
    private let original: ProfileForm

    init(profile: Profile) {
        original = ProfileForm(profile.details)
        _form = State(initialValue: original)
    }

    var body: some View {
        let t = app.strings
        NavigationStack {
            ProfileFormView(form: $form, subtitle: t[.measEditSubtitle], submitTitle: t[.measSave]) { draft in
                do {
                    try await app.updateProfile(draft)
                    dismiss()
                } catch {
                    problem = t[.commonError]
                }
            }
            .navigationTitle(t[.measEditStep])
            .navigationBarTitleDisplayMode(.inline)
            .asksBeforeDiscarding(form != original)
            .notice($problem, close: t[.commonClose])
        }
    }
}

extension View {
    /// Cancel button of an editing sheet. With unsaved changes it asks first, and swiping down does nothing.
    func asksBeforeDiscarding(_ hasChanges: Bool) -> some View { modifier(DiscardConfirmation(hasChanges: hasChanges)) }
}

private struct DiscardConfirmation: ViewModifier {
    let hasChanges: Bool
    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @State private var isAsking = false

    func body(content: Content) -> some View {
        let t = app.strings
        content
            .interactiveDismissDisabled(hasChanges)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button(t[.commonCancel]) { if hasChanges { isAsking = true } else { dismiss() } }
                }
            }
            .alert(t[.commonDiscardTitle], isPresented: $isAsking) {
                Button(t[.commonDiscard], role: .destructive) { dismiss() }
                Button(t[.commonKeepEditing], role: .cancel) {}
            } message: {
                Text(t[.commonDiscardMsg])
            }
    }
}
