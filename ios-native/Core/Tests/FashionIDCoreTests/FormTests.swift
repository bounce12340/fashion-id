import Foundation
import Testing
@testable import FashionIDCore

struct FormTests {
    @Test(arguments: [("36", 36.0), (" 36.5 ", 36.5), ("36,5", 36.5), ("３６．５", 36.5), ("９１，５", 91.5)])
    func readsNumbersAsPeopleTypeThem(text: String, value: Double) { #expect(parseMeasurement(text) == value) }

    @Test(arguments: ["", "abc", "-5", "3 6", "1e3", ".", "5.", "1.2.3", "٣٦"])
    func rejectsEverythingElse(text: String) { #expect(parseMeasurement(text) == nil) }

    @Test func rangesInInchesStayInsideTheMetricOnes() {
        for field in MeasurementField.allCases {
            let inches = field.range(in: .inches), cm = field.range(in: .centimeters)
            #expect(cm.contains(inches.lowerBound * 2.54) && cm.contains(inches.upperBound * 2.54))
            for unit in LengthUnit.allCases { #expect(field.range(in: unit).contains(Double(field.example(in: unit)))) }
        }
    }

    private func filledForm() -> ProfileForm {
        var form = ProfileForm()
        form.firstName = "  Ava "
        form.measurements = [.bust: "36", .waist: "28,5", .hips: "38"]
        form.styleTags = [.bold, .casual]
        return form
    }

    @Test func producesACleanDraft() throws {
        let form = filledForm()
        let draft = try form.validate().get()
        #expect(draft.firstName == "Ava")
        #expect(draft.waist == 28.5)
        #expect(draft.height == nil)
        #expect(draft.styleTags == [.casual, .bold])
        #expect(try ProfileForm(draft).validate().get() == draft)
    }

    @Test func collectsEveryProblem() {
        var form = filledForm()
        form.firstName = " "
        form.styleTags = []
        form.measurements = [.bust: "", .waist: "abc", .hips: "500", .height: "1"]
        guard case .failure(let errors) = form.validate() else { Issue.record("must fail"); return }
        let expected: [ProfileForm.Field: MeasurementError] = [
            .firstName: .required, .styleTags: .required,
            .measurement(.bust): .required, .measurement(.waist): .notANumber,
            .measurement(.hips): .outOfRange(20...86), .measurement(.height): .outOfRange(40...98),
        ]
        #expect(errors.byField == expected)
    }

    @Test func changingTheUnitConvertsWhatWasTyped() {
        var form = filledForm()
        form.measurements[.height] = "tall"
        form.changeUnit(to: .centimeters)
        #expect(form.measurements[.bust] == "91.4")
        #expect(form.measurements[.height] == "tall")
        form.changeUnit(to: .centimeters)
        #expect(form.measurements[.bust] == "91.4")
    }

    // MARK: Size charts

    private func row(_ size: String, _ ranges: [FitDimension: (String, String)] = [:]) -> SizeChartForm.Row {
        var row = SizeChartForm.Row()
        row.size = size
        for (dimension, bounds) in ranges { row.ranges[dimension] = .init(min: bounds.0, max: bounds.1) }
        return row
    }

    private func form(_ name: String, _ rows: [SizeChartForm.Row]) -> SizeChartForm {
        var form = SizeChartForm(unit: .centimeters)
        form.name = name
        form.rows = rows
        return form
    }

    @Test func returnsACleanChartAndIgnoresBlankRows() throws {
        let result = try form(" My shop ", [
            row(" 36 ", [.bust: ("80", "84")]), SizeChartForm.Row(),
            row("38", [.bust: ("84", "88"), .hips: ("92", "96,5")]),
        ]).validate().get()
        #expect(result.name == "My shop")
        #expect(result.chart.rows == [
            SizeChartRow(size: "36", ranges: [.bust: SizeRange(min: 80, max: 84)]),
            SizeChartRow(size: "38", ranges: [.bust: SizeRange(min: 84, max: 88), .hips: SizeRange(min: 92, max: 96.5)]),
        ])
        let stored = CustomSizeChart(id: UUID(), name: result.name, chart: result.chart)
        #expect(try SizeChartForm(stored).validate().get().chart == result.chart)
        #expect(stored.isValid)
    }

    @Test func collectsEveryChartProblemWithItsPosition() {
        let rows = [
            row("", [.bust: ("84", "80")]),
            row("38", [.bust: ("84", ""), .waist: ("x", "70"), .hips: ("36", "38")]),
            row("40"),
            row("a much too long label", [.bust: ("90", "94")]),
        ]
        guard case .failure(let errors) = form(" ", rows).validate() else { Issue.record("must fail"); return }
        let expected: [SizeChartForm.Field: SizeChartError] = [
            .name: .required, .size(rows[0].id): .required, .range(rows[0].id, .bust): .minAboveMax,
            .range(rows[1].id, .bust): .required, .range(rows[1].id, .waist): .notANumber,
            .range(rows[1].id, .hips): .outOfRange(50...220), .row(rows[2].id): .noRanges,
            .size(rows[3].id): .tooLong(max: 12),
        ]
        #expect(errors.byField == expected)
    }

    @Test func limitsTheNumberOfRows() {
        func problem(_ rows: [SizeChartForm.Row]) -> SizeChartError? {
            guard case .failure(let errors) = form("A", rows).validate() else { return nil }
            return errors.byField[.table]
        }
        #expect(problem([SizeChartForm.Row()]) == .noRows)
        #expect(problem((0...20).map { row("\($0)", [.bust: ("80", "84")]) }) == .tooManyRows(max: 20))
    }
}
