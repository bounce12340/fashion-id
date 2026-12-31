import FashionIDCore
import SwiftUI

struct SizeCheckView: View {
    let profile: Profile

    @Environment(AppModel.self) private var app
    @State private var customCharts: [CustomSizeChart] = []
    /// Nil = the built-in chart.
    @State private var chosenID: UUID?
    @State private var problem: String?

    private var chart: SizeChart { customCharts.first { $0.id == chosenID }?.chart ?? .standardUS }

    var body: some View {
        let t = app.strings
        let unit = profile.details.unit
        ScrollView {
            VStack(alignment: .leading, spacing: 20) {
                Text(t[.sizeSubtitle]).foregroundStyle(.mutedText)

                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text(t[.sizeChart])
                        Spacer()
                        // A plain menu picker does not grow when a long name wraps at large text sizes.
                        let name = customCharts.first { $0.id == chosenID }?.name ?? t[.sizeStandardName]
                        Menu {
                            Picker(t[.sizeChart], selection: $chosenID) {
                                Text(t[.sizeStandardName]).tag(UUID?.none)
                                ForEach(customCharts) { Text($0.name).tag(UUID?.some($0.id)) }
                            }
                            .pickerStyle(.inline)
                            .labelsHidden()
                        } label: {
                            HStack(spacing: 4) {
                                Text(name).multilineTextAlignment(.trailing)
                                Image(systemName: "chevron.up.chevron.down").imageScale(.small)
                            }
                            .frame(minHeight: 32)
                        }
                        .accessibilityLabel("\(t[.sizeChart]), \(name)")
                        .accessibilityIdentifier("chart-picker")
                    }
                    Divider()
                    NavigationLink(value: Route.sizeCharts) { Label(t[.sizeManageCharts], systemImage: "tablecells") }
                }
                .card()

                if let result = recommendSize(for: profile.details, chart: chart) {
                    RecommendationCard(result: result)
                    VStack(alignment: .leading, spacing: 18) {
                        Text(t[.sizeYourMeasurements]).font(.headline).accessibilityAddTraits(.isHeader)
                        ForEach(result.fits) { FitRow(fit: $0, size: result.size, unit: unit) }
                    }
                    .card()
                    ChartTable(rows: chart.resolved(in: unit), unit: unit, highlighted: result.size)
                }
                Text(t[.sizeDisclaimer]).font(.footnote).foregroundStyle(.mutedText)
            }
            .padding(20)
        }
        .background(.ivory)
        .navigationTitle(t[.sizeTitle])
        .onAppear { Task { await loadCharts() } }
        .notice($problem, close: t[.commonClose])
    }

    private func loadCharts() async {
        do {
            customCharts = try await app.store.sizeCharts()
            if !customCharts.contains(where: { $0.id == chosenID }) { chosenID = nil }
        } catch {
            problem = app.strings[.chartsLoadFailed]
        }
    }
}

private struct RecommendationCard: View {
    let result: SizeRecommendation
    @Environment(AppModel.self) private var app

    var body: some View {
        let t = app.strings
        VStack(spacing: 8) {
            Text(t[.sizeRecommendedSize]).font(.subheadline).foregroundStyle(.mutedOnInk)
            Text(result.size)
                .font(.system(size: 56, weight: .semibold, design: .serif))
                .minimumScaleFactor(0.4)
                .lineLimit(1)
                .foregroundStyle(.gold)
                .contentTransition(.opacity)
                .animation(.appear, value: result.size)
                .accessibilityIdentifier("suggested-size")
            if let outOfChart = result.outOfChart {
                Text(t(outOfChart == .above ? .sizeOutAbove : .sizeOutBelow, ["size": result.size]))
                    .font(.subheadline)
                    .foregroundStyle(.ivory)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth: .infinity)
        .card(.ink)
        .accessibilityElement(children: .combine)
    }
}

/// One measurement against the range of the suggested size.
private struct FitRow: View {
    let fit: DimensionFit
    let size: String
    let unit: LengthUnit
    @Environment(AppModel.self) private var app
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    var body: some View {
        let t = app.strings
        let color: Color = fit.status == .within ? .goldText : .errorText
        VStack(alignment: .leading, spacing: 8) {
            LabeledContent(t.label(fit.dimension)) {
                Text(formatMeasurement(fit.value, unit)).fontWeight(.semibold).monospacedDigit().foregroundStyle(.ink)
            }
            GeometryReader { area in
                Capsule().fill(.hairline)
                Circle().fill(color).frame(width: 12, height: 12)
                    .position(x: 6 + (area.size.width - 12) * fit.position, y: area.size.height / 2)
                    // Shows how the same body compares with another chart.
                    .animation(reduceMotion ? nil : .move, value: fit.position)
            }
            .frame(height: 8)
            Text(t.note(for: fit, size: size, unit: unit)).font(.subheadline).foregroundStyle(fit.status == .within ? .mutedText : .errorText)
        }
        .accessibilityElement(children: .combine)
    }
}

private struct ChartTable: View {
    let rows: [SizeChartRow]
    let unit: LengthUnit
    let highlighted: String
    @Environment(AppModel.self) private var app

    var body: some View {
        let t = app.strings
        VStack(alignment: .leading, spacing: 12) {
            Text(verbatim: "\(t[.sizeChart]) (\(unit.rawValue))").font(.headline).accessibilityAddTraits(.isHeader)
            Grid(horizontalSpacing: 8, verticalSpacing: 0) {
                GridRow {
                    ForEach([L10nKey.sizeSizeHeader, .sizeBustHeader, .sizeWaistHeader, .sizeHipsHeader], id: \.self) {
                        Text(t[$0]).fontWeight(.medium)
                    }
                }
                .foregroundStyle(.mutedText)
                .padding(.vertical, 8)
                // The label is unique only within a valid chart from the user, so rows go by position.
                ForEach(Array(rows.enumerated()), id: \.offset) { _, row in
                    let isHighlighted = row.size == highlighted
                    GridRow {
                        Text(row.size).fontWeight(.semibold)
                        ForEach(FitDimension.allCases, id: \.self) { Text(row.ranges[$0]?.text ?? "–") }
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 10)
                    .foregroundStyle(isHighlighted ? .goldText : .ink)
                    .fontWeight(isHighlighted ? .bold : nil)
                    .accessibilityAddTraits(isHighlighted ? .isSelected : [])
                }
            }
            .font(.footnote)
            .monospacedDigit()
            .minimumScaleFactor(0.7)
        }
        .card()
    }
}
