import Foundation

public enum FitDimension: String, Codable, CodingKeyRepresentable, CaseIterable, Sendable {
    case bust, waist, hips
}

public struct SizeRange: Codable, Equatable, Sendable {
    public var min: Double
    public var max: Double

    /// "33.5–35.5".
    public var text: String { "\(formatNumber(min))–\(formatNumber(max))" }
}

/// One row of a size chart. A missing dimension is ignored when scoring.
public struct SizeChartRow: Codable, Equatable, Sendable {
    public var size: String
    public var ranges: [FitDimension: SizeRange]
}

public struct SizeChart: Codable, Equatable, Sendable {
    /// Unit of every range in `rows`.
    public var unit: LengthUnit
    /// Ordered from smallest to largest.
    public var rows: [SizeChartRow]
}

extension SizeChart {
    public static let standardUS = SizeChart(unit: .inches, rows: [
        row("XS", 32...33, 24...25, 34...35),
        row("S", 34...35, 26...27, 36...37),
        row("M", 36...37, 28...29, 38...39),
        row("L", 38...40, 30...32, 40...42),
        row("XL", 41...43, 33...35, 43...45),
    ])

    private static func row(
        _ size: String, _ bust: ClosedRange<Double>, _ waist: ClosedRange<Double>, _ hips: ClosedRange<Double>
    ) -> SizeChartRow {
        func range(_ r: ClosedRange<Double>) -> SizeRange { SizeRange(min: r.lowerBound, max: r.upperBound) }
        return SizeChartRow(size: size, ranges: [.bust: range(bust), .waist: range(waist), .hips: range(hips)])
    }

    /// The rows as they are shown to, and judged for, a user measuring in `target`.
    ///
    /// Charts list whole numbers ("34–35", then "36–37"), which leaves 35.8 in no size at all. Gaps between
    /// neighbouring sizes are therefore split in the middle, so the ranges are continuous. Ranges are rounded
    /// here, once, so a value is never judged against a different number than the one on screen.
    public func resolved(in target: LengthUnit) -> [SizeChartRow] {
        // Whole centimetres after a conversion, otherwise one decimal.
        let decimals = unit != target && target == .centimeters ? 0 : 1
        func display(_ value: Double) -> Double { rounded(unit.convert(value, to: target), decimals: decimals) }

        var result = rows
        for dimension in FitDimension.allCases {
            var ranges = rows.enumerated()
                .compactMap { index, row in row.ranges[dimension].map { (index: index, range: $0) } }
                .sorted { ($0.range.min, $0.range.max, $0.index) < ($1.range.min, $1.range.max, $1.index) }
            for i in ranges.indices.dropLast() where ranges[i + 1].range.min > ranges[i].range.max {
                let middle = (ranges[i].range.max + ranges[i + 1].range.min) / 2
                ranges[i].range.max = middle
                ranges[i + 1].range.min = middle
            }
            for (index, range) in ranges {
                result[index].ranges[dimension] = SizeRange(min: display(range.min), max: display(range.max))
            }
        }
        return result
    }
}

// MARK: - Recommendation

public enum FitStatus: Sendable { case below, within, above }

public struct DimensionFit: Equatable, Sendable, Identifiable {
    public let dimension: FitDimension
    /// The body measurement, in the user's unit.
    public let value: Double
    /// The suggested size's range, in the user's unit, exactly as the table shows it.
    public let range: SizeRange

    public var id: FitDimension { dimension }

    public var status: FitStatus {
        value < range.min ? .below : value > range.max ? .above : .within
    }

    /// Where the value lies inside the range, 0...1, for progress bars.
    public var position: Double {
        guard range.max > range.min else { return value >= range.max ? 1 : 0 }
        return Swift.max(0, Swift.min(1, (value - range.min) / (range.max - range.min)))
    }
}

public struct SizeRecommendation: Equatable, Sendable {
    public enum OutOfChart: Sendable { case above, below }

    public let size: String
    /// One entry per dimension the chart defines for the suggested size.
    public let fits: [DimensionFit]
    /// Set when a measurement lies beyond the largest or smallest size; `size` is then only the closest one.
    /// If both happen, the larger overshoot decides.
    public let outOfChart: OutOfChart?
}

/// Higher is better: +3 per dimension inside its range, minus the distance (in inches) outside it.
func score(_ body: [FitDimension: Double], _ row: SizeChartRow, unit: LengthUnit) -> Double {
    row.ranges.reduce(0) { sum, entry in
        let value = body[entry.key] ?? 0
        let distance = max(entry.value.min - value, value - entry.value.max, 0)
        return sum + (distance > 0 ? -unit.toInches(distance) : 3)
    }
}

/// Picks the best-scoring size. Ties go to the smaller size (chart order). Returns nil for a chart without ranges.
public func recommendSize(for body: ProfileDraft, chart: SizeChart) -> SizeRecommendation? {
    // One decimal, like the measurement shown next to the range.
    let values: [FitDimension: Double] = [
        .bust: rounded(body.bust), .waist: rounded(body.waist), .hips: rounded(body.hips),
    ]
    let rows = chart.resolved(in: body.unit).filter { !$0.ranges.isEmpty }
    guard var best = rows.first else { return nil }
    for row in rows.dropFirst()
    where score(values, row, unit: body.unit) > score(values, best, unit: body.unit) {
        best = row
    }
    return SizeRecommendation(
        size: best.size,
        fits: FitDimension.allCases.compactMap { dimension in
            guard let range = best.ranges[dimension], let value = values[dimension] else { return nil }
            return DimensionFit(dimension: dimension, value: value, range: range)
        },
        outOfChart: outOfChart(values, rows)
    )
}

private func outOfChart(_ body: [FitDimension: Double], _ rows: [SizeChartRow]) -> SizeRecommendation.OutOfChart? {
    var result: SizeRecommendation.OutOfChart?
    var largest = 0.0
    for (dimension, value) in body {
        let ranges = rows.compactMap { $0.ranges[dimension] }
        guard let top = ranges.map(\.max).max(), let bottom = ranges.map(\.min).min() else { continue }
        if value - top > largest { (result, largest) = (.above, value - top) }
        if bottom - value > largest { (result, largest) = (.below, bottom - value) }
    }
    return result
}
