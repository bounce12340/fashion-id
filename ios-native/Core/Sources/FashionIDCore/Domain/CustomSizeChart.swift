import Foundation

/// A size chart typed in by the user, e.g. copied from a shop's size page.
public struct CustomSizeChart: Codable, Equatable, Identifiable, Sendable {
    public static let maxCount = 10
    public static let maxRows = 20
    public static let maxNameLength = 40
    public static let maxSizeLength = 12

    public let id: UUID
    public var name: String
    public var chart: SizeChart

    /// False for damaged data: a chart with any invalid row would mislead.
    var isValid: Bool {
        checkText(name, max: Self.maxNameLength) == nil
            && (1...Self.maxRows).contains(chart.rows.count)
            && chart.rows.allSatisfy { row in
                checkText(row.size, max: Self.maxSizeLength) == nil && !row.ranges.isEmpty
                    && row.ranges.allSatisfy { checkRange($0.value, $0.key, chart.unit) == nil }
            }
    }
}

public enum SizeChartError: Equatable, Sendable {
    case required
    case notANumber
    case outOfRange(ClosedRange<Double>)
    case tooLong(max: Int)
    case minAboveMax
    case noRows
    case tooManyRows(max: Int)
    /// The row has a size label but no measurement range.
    case noRanges
}

/// Text of the size chart editor.
public struct SizeChartForm: Equatable, Sendable {
    public struct Bounds: Equatable, Sendable {
        public var min = ""
        public var max = ""

        public init(min: String = "", max: String = "") {
            self.min = min
            self.max = max
        }

        var isBlank: Bool { min.isBlank && max.isBlank }
    }

    public struct Row: Equatable, Identifiable, Sendable {
        public let id = UUID()
        public var size = ""
        /// A dimension with both fields empty is simply not part of the chart.
        public var ranges = Dictionary(uniqueKeysWithValues: FitDimension.allCases.map { ($0, Bounds()) })
        public init() {}
        var isBlank: Bool { size.isBlank && ranges.values.allSatisfy(\.isBlank) }
    }

    public enum Field: Hashable, Sendable {
        case name
        /// The table as a whole.
        case table
        /// One row as a whole.
        case row(UUID)
        case size(UUID)
        case range(UUID, FitDimension)
    }

    public var name = ""
    public var unit: LengthUnit
    public var rows: [Row]

    public init(unit: LengthUnit) {
        self.unit = unit
        rows = [Row(), Row(), Row()]
    }

    public init(_ existing: CustomSizeChart) {
        name = existing.name
        unit = existing.chart.unit
        rows = existing.chart.rows.map { source in
            var row = Row()
            row.size = source.size
            for (dimension, range) in source.ranges {
                row.ranges[dimension] = Bounds(min: formatNumber(range.min), max: formatNumber(range.max))
            }
            return row
        }
    }

    /// Completely blank rows are ignored.
    public func validate() -> Result<(name: String, chart: SizeChart), ValidationErrors<Field, SizeChartError>> {
        var errors: [Field: SizeChartError] = [:]
        var result: [SizeChartRow] = []
        let name = name.trimmed
        errors[.name] = checkText(name, max: CustomSizeChart.maxNameLength)

        for form in rows where !form.isBlank {
            var row = SizeChartRow(size: form.size.trimmed, ranges: [:])
            errors[.size(form.id)] = checkText(row.size, max: CustomSizeChart.maxSizeLength)
            let filled = form.ranges.filter { !$0.value.isBlank }
            if filled.isEmpty { errors[.row(form.id)] = .noRanges }
            for (dimension, bounds) in filled {
                let field = Field.range(form.id, dimension)
                if bounds.min.isBlank || bounds.max.isBlank {
                    errors[field] = .required
                } else if let min = parseMeasurement(bounds.min), let max = parseMeasurement(bounds.max) {
                    let range = SizeRange(min: min, max: max)
                    row.ranges[dimension] = range
                    errors[field] = checkRange(range, dimension, unit)
                } else {
                    errors[field] = .notANumber
                }
            }
            result.append(row)
        }
        if result.isEmpty { errors[.table] = .noRows }
        if result.count > CustomSizeChart.maxRows { errors[.table] = .tooManyRows(max: CustomSizeChart.maxRows) }
        guard errors.isEmpty else { return .failure(ValidationErrors(errors)) }
        return .success((name, SizeChart(unit: unit, rows: result)))
    }
}

private func checkText(_ text: String, max: Int) -> SizeChartError? {
    text.isBlank ? .required : text.count > max ? .tooLong(max: max) : nil
}

private func checkRange(_ range: SizeRange, _ dimension: FitDimension, _ unit: LengthUnit) -> SizeChartError? {
    let field: MeasurementField = switch dimension {
    case .bust: .bust
    case .waist: .waist
    case .hips: .hips
    }
    let allowed = field.range(in: unit)
    guard allowed.contains(range.min), allowed.contains(range.max) else { return .outOfRange(allowed) }
    return range.min > range.max ? .minAboveMax : nil
}
