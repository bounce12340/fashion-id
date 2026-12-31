import Foundation

/// Names and messages for domain values. The switches make a missing text a compile error.
extension Strings {
    public func label(_ tag: StyleTag) -> String {
        switch tag {
        case .casual: self[.styleCasual]
        case .minimalist: self[.styleMinimalist]
        case .bold: self[.styleBold]
        case .romantic: self[.styleRomantic]
        case .formal: self[.styleFormal]
        case .streetwear: self[.styleStreetwear]
        }
    }

    public func label(_ ratio: BodyRatio) -> String {
        switch ratio {
        case .longerTorso: self[.measLongerTorso]
        case .equal: self[.measEqual]
        case .longerLegs: self[.measLongerLegs]
        }
    }

    public func label(_ category: GarmentCategory) -> String {
        switch category {
        case .tops: self[.tryonCatTops]
        case .bottoms: self[.tryonCatBottoms]
        case .dresses: self[.tryonCatDresses]
        case .outerwear: self[.tryonCatOuterwear]
        }
    }

    public func label(_ slot: PhotoSlot) -> String {
        switch slot {
        case .front: self[.photosFront]
        case .side: self[.photosSide]
        case .back: self[.photosBack]
        }
    }

    public func label(_ dimension: FitDimension) -> String {
        switch dimension {
        case .bust: self[.sizeBustHeader]
        case .waist: self[.sizeWaistHeader]
        case .hips: self[.sizeHipsHeader]
        }
    }

    public func label(_ field: MeasurementField) -> String {
        switch field {
        case .bust: self[.measBust]
        case .waist: self[.measWaist]
        case .hips: self[.measHips]
        case .height: self[.measHeight]
        case .shoulderWidth: self[.measShoulder]
        case .armLength: self[.measArmLength]
        }
    }

    public func label(_ unit: LengthUnit) -> String {
        unit == .inches ? self[.unitImperial] : self[.unitMetric]
    }

    public func label(_ reason: ReportReason) -> String {
        switch reason {
        case .inappropriate: self[.reportInappropriate]
        case .wrongBody: self[.reportWrongBody]
        case .offensive: self[.reportOffensive]
        case .other: self[.reportOther]
        }
    }

    public func message(_ code: TryOnError.Code) -> String {
        switch code {
        case .notConfigured: self[.tryonErrNotConfigured]
        case .network: self[.tryonErrNetwork]
        case .unconfirmed: self[.tryonErrUnconfirmed]
        case .rateLimited: self[.tryonErrRateLimited]
        case .dailyLimit: self[.tryonErrDailyLimit]
        case .busy: self[.tryonErrBusy]
        case .imageTooLarge: self[.tryonErrImageTooLarge]
        case .invalidImage: self[.tryonErrInvalidImage]
        case .noProductImage: self[.tryonErrNoProductImage]
        case .server, .invalidResponse: self[.tryonErrServer]
        case .failed: self[.tryonErrFailed]
        case .timeout: self[.tryonErrTimeout]
        case .cancelled: self[.commonError]
        }
    }

    public func message(_ error: MeasurementError, unit: LengthUnit) -> String {
        switch error {
        case .required: self[.measErrRequired]
        case .notANumber: self[.measErrNotNumber]
        case .outOfRange(let range): rangeMessage(range, unit)
        }
    }

    public func message(_ error: SizeChartError, unit: LengthUnit) -> String {
        switch error {
        case .required: self[.measErrRequired]
        case .notANumber: self[.measErrNotNumber]
        case .outOfRange(let range): rangeMessage(range, unit)
        case .tooLong(let max): self(.chartsErrTooLong, ["max": max])
        case .minAboveMax: self[.chartsErrMinAboveMax]
        case .noRows: self[.chartsErrNoRows]
        case .tooManyRows(let max): self(.chartsErrTooManyRows, ["max": max])
        case .noRanges: self[.chartsErrNoRanges]
        }
    }

    private func rangeMessage(_ range: ClosedRange<Double>, _ unit: LengthUnit) -> String {
        self(.measErrRange, [
            "min": formatNumber(range.lowerBound), "max": formatNumber(range.upperBound), "unit": unit.rawValue,
        ])
    }

    /// "Your waist (31 in) is above the M range (27.5–29.5 in) …"
    public func note(for fit: DimensionFit, size: String, unit: LengthUnit) -> String {
        let key: L10nKey = switch fit.status {
        case .within: .sizeNoteWithin
        case .above: .sizeNoteAbove
        case .below: .sizeNoteBelow
        }
        return self(key, [
            "dimension": label(fit.dimension), "value": formatMeasurement(fit.value, unit),
            "size": size, "range": "\(fit.range.text) \(unit.rawValue)",
        ])
    }
}
