import FashionIDCore
import SwiftUI

/// The size charts that the user copied from shops.
struct SizeChartsView: View {
    let defaultUnit: LengthUnit

    private enum Editor: Identifiable {
        case new
        case existing(CustomSizeChart)

        var id: UUID? {
            if case .existing(let chart) = self { chart.id } else { nil }
        }
    }

    @Environment(AppModel.self) private var app
    @State private var charts: [CustomSizeChart]?
    @State private var editor: Editor?
    @State private var toDelete: CustomSizeChart?
    @State private var problem: String?

    var body: some View {
        let t = app.strings
        List {
            Section {
                ForEach(charts ?? []) { chart in
                    Button { editor = .existing(chart) } label: {
                        VStack(alignment: .leading, spacing: 4) {
                            Text(chart.name).foregroundStyle(.ink)
                            Text(t(.chartsRowCount, ["n": chart.chart.rows.count, "unit": chart.chart.unit.rawValue]))
                                .font(.footnote)
                                .foregroundStyle(.mutedText)
                        }
                    }
                    .swipeActions {
                        Button(t[.commonDelete], role: .destructive) { toDelete = chart }
                    }
                }
                if charts?.isEmpty == true { Text(t[.chartsEmpty]).foregroundStyle(.mutedText) }
            } header: {
                Text(t[.chartsSubtitle]).font(.body).foregroundStyle(.mutedText).textCase(nil).padding(.bottom, 8)
            }
            Button { addChart() } label: { Label(t[.chartsAdd], systemImage: "plus") }.disabled(charts == nil)
        }
        .ivoryForm()
        .navigationTitle(t[.chartsLabel])
        .navigationBarTitleDisplayMode(.inline)
        .task { await load() }
        .sheet(item: $editor) { editor in
            switch editor {
            case .new: SizeChartEditor(chartID: nil, form: SizeChartForm(unit: defaultUnit), onSaved: load)
            case .existing(let chart):
                SizeChartEditor(chartID: chart.id, form: SizeChartForm(chart), onSaved: load) {
                    await delete(chart)
                }
            }
        }
        .alert(t(.chartsDeleteTitle, ["name": toDelete?.name ?? ""]), isPresented: $toDelete.isPresent(), presenting: toDelete) { chart in
            Button(t[.commonDelete], role: .destructive) { Task { await delete(chart) } }
            Button(t[.commonCancel], role: .cancel) {}
        } message: { _ in
            Text(t[.chartsDeleteMsg])
        }
        .notice($problem, close: t[.commonClose])
    }

    private func addChart() {
        if (charts?.count ?? 0) < CustomSizeChart.maxCount {
            editor = .new
        } else {
            problem = app.strings(.chartsLimit, ["max": CustomSizeChart.maxCount])
        }
    }

    private func load() async {
        do { charts = try await app.store.sizeCharts() } catch { problem = app.strings[.chartsLoadFailed] }
    }

    private func delete(_ chart: CustomSizeChart) async {
        do {
            try await app.store.deleteSizeChart(id: chart.id)
            await load()
        } catch {
            problem = app.strings[.commonError]
        }
    }
}

private struct SizeChartEditor: View {
    private enum TextFieldID: Hashable {
        case name
        case size(UUID)
        case min(UUID, FitDimension)
        case max(UUID, FitDimension)
    }

    let chartID: UUID?
    let onSaved: () async -> Void
    /// Nil for a new chart.
    let onDelete: (() async -> Void)?

    @Environment(AppModel.self) private var app
    @Environment(\.dismiss) private var dismiss
    @FocusState private var focus: TextFieldID?
    @State private var form: SizeChartForm
    @State private var showsProblems = false
    @State private var failedAttempts = 0
    @State private var isSaving = false
    @State private var isDeleting = false
    @State private var problem: String?
    private let original: SizeChartForm

    init(chartID: UUID?, form: SizeChartForm, onSaved: @escaping () async -> Void, onDelete: (() async -> Void)? = nil) {
        self.chartID = chartID
        self.onSaved = onSaved
        self.onDelete = onDelete
        original = form
        _form = State(initialValue: form)
    }

    private var problems: [SizeChartForm.Field: SizeChartError] {
        guard showsProblems, case .failure(let errors) = form.validate() else { return [:] }
        return errors.byField
    }

    var body: some View {
        let t = app.strings
        NavigationStack {
            Form {
                Section(t[.chartsName]) {
                    TextField(t[.chartsNamePlaceholder], text: $form.name)
                        .focused($focus, equals: .name)
                        .accessibilityLabel(t[.chartsName])
                    problemText(.name)
                }
                Section {
                    Picker(t[.homeUnit], selection: $form.unit) {
                        ForEach([LengthUnit.inches, .centimeters], id: \.self) { Text(t.label($0)).tag($0) }
                    }
                    .pickerStyle(.segmented)
                } footer: {
                    Text(t[.chartsUnitHint])
                }
                Section { problemText(.table) } footer: { Text(t[.chartsRowHint]) }
                ForEach($form.rows) { $row in
                    rowSection($row)
                }
                Section {
                    if form.rows.count < CustomSizeChart.maxRows {
                        Button { withAnimation(.appear) { form.rows.append(SizeChartForm.Row()) } } label: { Label(t[.chartsAddRow], systemImage: "plus") }
                    }
                }
                Section {
                    VStack(spacing: 12) {
                        if !problems.isEmpty { ProblemText(t[.measErrSummary]) }
                        Button(t[.chartsSave]) { save() }.buttonStyle(.main).disabled(isSaving)
                        if onDelete != nil {
                            Button(t[.commonDelete], role: .destructive) { isDeleting = true }.buttonStyle(.borderless).padding(8)
                        }
                    }
                    .frame(maxWidth: .infinity)
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
                }
            }
            .ivoryForm()
            .scrollDismissesKeyboard(.interactively)
            .sensoryFeedback(.error, trigger: failedAttempts)
            .navigationTitle(t[chartID == nil ? .chartsNewTitle : .chartsEditTitle])
            .navigationBarTitleDisplayMode(.inline)
            .asksBeforeDiscarding(form != original)
            .toolbar {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button(t[.commonDone]) { focus = nil }
                }
            }
            .alert(t(.chartsDeleteTitle, ["name": original.name]), isPresented: $isDeleting) {
                Button(t[.commonDelete], role: .destructive) {
                    Task {
                        await onDelete?()
                        dismiss()
                    }
                }
                Button(t[.commonCancel], role: .cancel) {}
            } message: {
                Text(t[.chartsDeleteMsg])
            }
            .notice($problem, close: t[.commonClose])
        }
    }

    private func rowSection(_ row: Binding<SizeChartForm.Row>) -> some View {
        let t = app.strings
        let id = row.wrappedValue.id
        return Section {
            HStack {
                Text(t[.chartsSize])
                TextField(t[.chartsSizePlaceholder], text: row.size)
                    .multilineTextAlignment(.trailing)
                    .autocorrectionDisabled()
                    .textInputAutocapitalization(.characters)
                    .focused($focus, equals: .size(id))
                    .accessibilityLabel(t[.chartsSize])
            }
            problemText(.size(id))
            ForEach(FitDimension.allCases, id: \.self) { dimension in
                VStack(alignment: .leading, spacing: 6) {
                    HStack {
                        Text(t.label(dimension))
                        Spacer()
                        boundField(row, dimension, \.min, .min(id, dimension), placeholder: t[.chartsMin])
                        Text(verbatim: "–").foregroundStyle(.mutedText).accessibilityHidden(true)
                        boundField(row, dimension, \.max, .max(id, dimension), placeholder: t[.chartsMax])
                        Text(form.unit.rawValue).foregroundStyle(.mutedText)
                    }
                    problemText(.range(id, dimension))
                }
            }
            problemText(.row(id))
            if form.rows.count > 1 {
                Button(t[.chartsRemoveRow], role: .destructive) { withAnimation(.appear) { form.rows.removeAll { $0.id == id } } }
            }
        }
    }

    private func boundField(
        _ row: Binding<SizeChartForm.Row>, _ dimension: FitDimension,
        _ bound: WritableKeyPath<SizeChartForm.Bounds, String> & Sendable, _ fieldID: TextFieldID, placeholder: String
    ) -> some View {
        TextField(placeholder, text: Binding {
            row.wrappedValue.ranges[dimension]?[keyPath: bound] ?? ""
        } set: {
            row.wrappedValue.ranges[dimension, default: .init()][keyPath: bound] = $0
        })
        .keyboardType(.decimalPad)
        .focused($focus, equals: fieldID)
        .multilineTextAlignment(.center)
        .frame(width: 68)
        .frame(minHeight: 34)
        .background(.ivory, in: .rect(cornerRadius: 8))
        .accessibilityLabel("\(app.strings.label(dimension)), \(placeholder)")
    }

    @ViewBuilder
    private func problemText(_ field: SizeChartForm.Field) -> some View {
        if let problem = problems[field] { ProblemText(app.strings.message(problem, unit: form.unit)) }
    }

    private func save() {
        focus = nil
        guard case .success(let valid) = form.validate() else {
            failedAttempts += 1
            withAnimation(.appear) { showsProblems = true }
            return
        }
        isSaving = true
        Task {
            defer { isSaving = false }
            do {
                if try await app.store.saveSizeChart(id: chartID, name: valid.name, chart: valid.chart) {
                    await onSaved()
                    dismiss()
                } else {
                    problem = app.strings(.chartsLimit, ["max": CustomSizeChart.maxCount])
                }
            } catch {
                problem = app.strings[.chartsSaveFailed]
            }
        }
    }
}
