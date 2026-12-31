import Foundation

/// Text and choices of the measurements form, shared by onboarding and "Edit profile".
public struct ProfileForm: Equatable, Sendable {
    public enum Field: Hashable, Sendable {
        case firstName, styleTags
        case measurement(MeasurementField)
    }

    public static let maxNameLength = 40

    public var firstName = ""
    public private(set) var unit = LengthUnit.inches
    public var measurements: [MeasurementField: String] = [:]
    public var bodyRatio = BodyRatio.equal
    public var styleTags: Set<StyleTag> = []

    public init() {}

    public init(_ draft: ProfileDraft) {
        firstName = draft.firstName
        unit = draft.unit
        bodyRatio = draft.bodyRatio
        styleTags = Set(draft.styleTags)
        let values: [(MeasurementField, Double?)] = [
            (.bust, draft.bust), (.waist, draft.waist), (.hips, draft.hips),
            (.height, draft.height), (.shoulderWidth, draft.shoulderWidth), (.armLength, draft.armLength),
        ]
        for (field, value) in values { measurements[field] = value.map(formatNumber) }
    }

    /// Converts what was already typed, so "36 in" does not silently become "36 cm".
    public mutating func changeUnit(to newUnit: LengthUnit) {
        guard newUnit != unit else { return }
        for (field, text) in measurements {
            if let value = parseMeasurement(text) {
                measurements[field] = formatNumber(unit.convert(value, to: newUnit))
            }
        }
        unit = newUnit
    }

    /// The draft only ever contains finite numbers inside the allowed ranges.
    public func validate() -> Result<ProfileDraft, ValidationErrors<Field, MeasurementError>> {
        var errors: [Field: MeasurementError] = [:]
        var values: [MeasurementField: Double] = [:]
        let name = String(firstName.trimmed.prefix(Self.maxNameLength))
        if name.isEmpty { errors[.firstName] = .required }
        if styleTags.isEmpty { errors[.styleTags] = .required }
        for field in MeasurementField.allCases {
            switch validateMeasurement(field, measurements[field] ?? "", unit: unit) {
            case .success(let value): values[field] = value
            case .failure(let error): errors[.measurement(field)] = error
            }
        }
        guard errors.isEmpty, let bust = values[.bust], let waist = values[.waist], let hips = values[.hips] else {
            return .failure(ValidationErrors(errors))
        }
        return .success(ProfileDraft(
            firstName: name, unit: unit, bust: bust, waist: waist, hips: hips,
            height: values[.height], shoulderWidth: values[.shoulderWidth], armLength: values[.armLength],
            bodyRatio: bodyRatio, styleTags: StyleTag.allCases.filter(styleTags.contains)
        ))
    }
}

/// What is wrong with a form, by field.
public struct ValidationErrors<Field: Hashable & Sendable, Problem: Equatable & Sendable>: Error, Equatable, Sendable {
    public let byField: [Field: Problem]
    init(_ byField: [Field: Problem]) { self.byField = byField }
}

extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var isBlank: Bool { trimmed.isEmpty }
}
