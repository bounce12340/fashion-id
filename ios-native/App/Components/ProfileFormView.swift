import FashionIDCore
import SwiftUI

/// The questions about the user, for onboarding and for editing later.
struct ProfileFormView: View {
    @Binding var form: ProfileForm
    var step: String?
    let subtitle: String
    let submitTitle: String
    let onSubmit: (ProfileDraft) async -> Void

    @Environment(AppModel.self) private var app
    @FocusState private var focus: ProfileForm.Field?
    /// Problems are only pointed out after the first attempt to continue, and then disappear as they are fixed.
    @State private var showsProblems = false
    @State private var isSubmitting = false
    @State private var failedAttempts = 0
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var problems: [ProfileForm.Field: MeasurementError] {
        guard showsProblems, case .failure(let errors) = form.validate() else { return [:] }
        return errors.byField
    }

    private static let fieldOrder: [ProfileForm.Field] =
        [.firstName] + MeasurementField.allCases.map(ProfileForm.Field.measurement) + [.styleTags]

    var body: some View {
        let t = app.strings
        ScrollViewReader { scroller in
            Form {
                Section {
                    VStack(alignment: .leading, spacing: 8) {
                        if let step { Text(step).font(.subheadline.weight(.semibold)).foregroundStyle(.goldText) }
                        Text(subtitle).foregroundStyle(.mutedText)
                    }
                    .listRowBackground(Color.clear)
                }

                Section(t[.measFirstName]) {
                    withProblem(.firstName) {
                        TextField(t[.measFirstNamePlaceholder], text: $form.firstName)
                            .textContentType(.givenName)
                            .submitLabel(.done)
                            .focused($focus, equals: .firstName)
                            .onChange(of: form.firstName) { _, name in
                                if name.count > ProfileForm.maxNameLength { form.firstName = String(name.prefix(ProfileForm.maxNameLength)) }
                            }
                            .accessibilityLabel(t[.measFirstName])
                    }
                }

                Section {
                    Picker(t[.settingsMeasurementUnits], selection: Binding { form.unit } set: { form.changeUnit(to: $0) }) {
                        ForEach([LengthUnit.inches, .centimeters], id: \.self) { Text(t.label($0)).tag($0) }
                    }
                    .pickerStyle(.segmented)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }

                Section {
                    ForEach(MeasurementField.allCases, id: \.self, content: measurementRow)
                }

                Section {
                    Picker(t[.measBodyRatio], selection: $form.bodyRatio) {
                        ForEach(BodyRatio.allCases, id: \.self) { Text(t.label($0)).tag($0) }
                    }
                }

                Section(t[.measStyleTags]) {
                    withProblem(.styleTags) {
                        FlowLayout {
                            ForEach(StyleTag.allCases, id: \.self) { tag in
                                Chip(title: t.label(tag), isOn: form.styleTags.contains(tag)) {
                                    form.styleTags.formSymmetricDifference([tag])
                                }
                            }
                        }
                        .padding(.vertical, 4)
                    }
                }

                Section {
                    VStack(spacing: 12) {
                        if !problems.isEmpty { ProblemText(t[.measErrSummary]) }
                        Button(submitTitle) { submit(scroller) }.buttonStyle(.main).disabled(isSubmitting)
                    }
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
            }
            .ivoryForm()
            .scrollDismissesKeyboard(.interactively)
            .sensoryFeedback(.error, trigger: failedAttempts)
            .toolbar {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button(t[.commonDone]) { focus = nil }
                }
            }
        }
    }

    private func measurementRow(_ field: MeasurementField) -> some View {
        let t = app.strings
        return withProblem(.measurement(field)) {
            HStack {
                VStack(alignment: .leading) {
                    Text(t.label(field))
                    if !field.isRequired { Text(t[.measOptional]).font(.caption).foregroundStyle(.mutedText) }
                }
                Spacer()
                TextField(
                    t(.measExample, ["value": field.example(in: form.unit)]),
                    text: Binding { form.measurements[field] ?? "" } set: { form.measurements[field] = $0 }
                )
                .keyboardType(.decimalPad)
                .multilineTextAlignment(.trailing)
                .focused($focus, equals: .measurement(field))
                .accessibilityLabel(t.label(field))
                Text(form.unit.rawValue).foregroundStyle(.mutedText)
            }
            .contentShape(.rect)
            .onTapGesture { focus = .measurement(field) }
        }
    }

    private func withProblem(_ field: ProfileForm.Field, @ViewBuilder content: () -> some View) -> some View {
        VStack(alignment: .leading, spacing: 6) {
            content()
            if let problem = problems[field] { ProblemText(app.strings.message(problem, unit: form.unit)) }
        }
        .id(field)
    }

    private func submit(_ scroller: ScrollViewProxy) {
        focus = nil
        switch form.validate() {
        case .success(let draft):
            isSubmitting = true
            Task {
                await onSubmit(draft)
                isSubmitting = false
            }
        case .failure(let errors):
            failedAttempts += 1
            withAnimation(.appear) { showsProblems = true }
            guard let first = Self.fieldOrder.first(where: { errors.byField[$0] != nil }) else { return }
            withAnimation(reduceMotion ? nil : .move) { scroller.scrollTo(first, anchor: .center) }
            AccessibilityNotification.Announcement(app.strings[.measErrSummary]).post()
        }
    }
}

struct ProblemText: View {
    private let text: String
    init(_ text: String) { self.text = text }

    var body: some View {
        // Not a Label: inside a Form that reserves a wide column for the icon.
        HStack(alignment: .firstTextBaseline, spacing: 6) {
            Image(systemName: "exclamationmark.circle").accessibilityHidden(true)
            Text(text)
        }
        .font(.footnote)
        .foregroundStyle(.errorText)
    }
}

struct Chip: View {
    let title: String
    let isOn: Bool
    let toggle: () -> Void

    @State private var taps = 0

    var body: some View {
        Button {
            taps += 1
            toggle()
        } label: {
            Text(title)
                .font(.subheadline)
                .padding(.horizontal, 14)
                .frame(minHeight: 40)
                .foregroundStyle(isOn ? .ivory : .ink)
                .background(isOn ? .ink : .white, in: .capsule)
                .overlay { Capsule().strokeBorder(isOn ? .ink : .mutedOnInk) }
                .contentShape(.capsule)
                .animation(.recolor, value: isOn)
        }
        // Otherwise a tap anywhere in the list row would trigger every chip in it.
        .buttonStyle(.pressable)
        .sensoryFeedback(.selection, trigger: taps)
        .accessibilityAddTraits(isOn ? .isSelected : [])
    }
}
