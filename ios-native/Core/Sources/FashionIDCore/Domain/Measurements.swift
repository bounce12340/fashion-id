import Foundation

public enum LengthUnit: String, Codable, CaseIterable, Sendable {
    case inches = "in"
    case centimeters = "cm"

    static let cmPerInch = 2.54

    public func toInches(_ value: Double) -> Double { self == .centimeters ? value / Self.cmPerInch : value }
    public func fromInches(_ value: Double) -> Double { self == .centimeters ? value * Self.cmPerInch : value }

    public func convert(_ value: Double, to other: LengthUnit) -> Double {
        self == other ? value : other.fromInches(toInches(value))
    }
}

func rounded(_ value: Double, decimals: Int = 1) -> Double {
    let factor = pow(10, Double(decimals))
    return (value * factor).rounded() / factor
}

/// "36", "91.5": at most one decimal and no trailing zero.
public func formatNumber(_ value: Double) -> String {
    let value = rounded(value)
    return value == value.rounded() ? String(Int(value)) : String(value)
}

/// "36 in", "91.5 cm".
public func formatMeasurement(_ value: Double, _ unit: LengthUnit) -> String {
    "\(formatNumber(value)) \(unit.rawValue)"
}

public enum MeasurementField: String, CaseIterable, Sendable {
    case bust, waist, hips, height, shoulderWidth, armLength

    public var isRequired: Bool { self == .bust || self == .waist || self == .hips }

    /// Placeholder example shown in the form.
    public func example(in unit: LengthUnit) -> Int {
        switch self {
        case .bust: unit == .inches ? 36 : 91
        case .waist: unit == .inches ? 28 : 71
        case .hips: unit == .inches ? 38 : 96
        case .height: unit == .inches ? 65 : 165
        case .shoulderWidth: unit == .inches ? 15 : 38
        case .armLength: unit == .inches ? 23 : 58
        }
    }

    /// Sanity range for an adult body: whole numbers, defined in cm and always inside the cm range.
    public func range(in unit: LengthUnit) -> ClosedRange<Double> {
        let cm: ClosedRange<Double> = switch self {
        case .bust: 50...200
        case .waist: 40...200
        case .hips: 50...220
        case .height: 100...250
        case .shoulderWidth: 20...80
        case .armLength: 30...110
        }
        guard unit == .inches else { return cm }
        return (cm.lowerBound / LengthUnit.cmPerInch).rounded(.up)...(cm.upperBound / LengthUnit.cmPerInch).rounded(.down)
    }
}

/// Parses user input. Accepts "36", "36.5", "36,5" and full-width digits (common with CJK keyboards).
/// Returns nil for anything that is not a plain positive decimal.
func parseMeasurement(_ raw: String) -> Double? {
    let text = String(String.UnicodeScalarView(
        raw.trimmingCharacters(in: .whitespacesAndNewlines).unicodeScalars.map { scalar in
            // Full-width ０-９ ． ， sit at a fixed distance from their ASCII counterparts.
            (0xFF10...0xFF19).contains(scalar.value) || scalar.value == 0xFF0E || scalar.value == 0xFF0C
                ? Unicode.Scalar(scalar.value - 0xFEE0) ?? scalar
                : scalar
        }
    )).replacingOccurrences(of: ",", with: ".")
    guard text.wholeMatch(of: /[0-9]+(\.[0-9]+)?/) != nil, let value = Double(text), value.isFinite else { return nil }
    return value
}

public enum MeasurementError: Error, Equatable, Sendable {
    case required
    case notANumber
    case outOfRange(ClosedRange<Double>)
}

/// An empty optional field is valid and has no value.
func validateMeasurement(
    _ field: MeasurementField, _ raw: String, unit: LengthUnit
) -> Result<Double?, MeasurementError> {
    if raw.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
        return field.isRequired ? .failure(.required) : .success(nil)
    }
    guard let value = parseMeasurement(raw) else { return .failure(.notANumber) }
    let range = field.range(in: unit)
    return range.contains(value) ? .success(value) : .failure(.outOfRange(range))
}
