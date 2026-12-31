import Foundation
import Testing
@testable import FashionIDCore

struct SizingTests {
    private func recommend(_ bust: Double, _ waist: Double, _ hips: Double, _ unit: LengthUnit = .inches, chart: SizeChart = .standardUS) -> SizeRecommendation? {
        recommendSize(for: .sample(bust: bust, waist: waist, hips: hips, unit: unit), chart: chart)
    }

    private func chart(_ unit: LengthUnit, _ rows: [(String, [FitDimension: ClosedRange<Double>])]) -> SizeChart {
        SizeChart(unit: unit, rows: rows.map { size, ranges in
            SizeChartRow(size: size, ranges: ranges.mapValues { SizeRange(min: $0.lowerBound, max: $0.upperBound) })
        })
    }

    @Test func picksTheSizeThatContainsEveryMeasurement() throws {
        let result = try #require(recommend(36, 28, 38))
        #expect(result.size == "M")
        #expect(result.outOfChart == nil)
        #expect(result.fits.map(\.dimension) == [.bust, .waist, .hips])
        #expect(result.fits.allSatisfy { $0.status == .within })
    }

    @Test func judgesMetricProfilesInCentimetres() throws {
        let result = try #require(recommend(91.5, 71, 96.5, .centimeters))
        #expect(result.size == "M")
        #expect(result.fits[0].value == 91.5)
        #expect(result.fits[0].range == SizeRange(min: 90, max: 95))
    }

    @Test(arguments: [(91, 71, 96, LengthUnit.centimeters, "M"), (33.5, 25.5, 35.5, .inches, "XS")])
    func leavesNoGapBetweenSizes(bust: Double, waist: Double, hips: Double, unit: LengthUnit, size: String) throws {
        let result = try #require(recommend(bust, waist, hips, unit))
        #expect(result.size == size)
        #expect(result.fits.allSatisfy { $0.status == .within })
    }

    @Test(arguments: LengthUnit.allCases, FitDimension.allCases)
    func everyValueInsideTheChartIsInsideADisplayedRange(unit: LengthUnit, dimension: FitDimension) {
        let ranges = SizeChart.standardUS.resolved(in: unit).compactMap { $0.ranges[dimension] }
        for tenth in Int(ranges.first!.min * 10)...Int(ranges.last!.max * 10) {
            let value = Double(tenth) / 10
            #expect(ranges.contains { $0.min <= value && value <= $0.max }, "\(value)")
        }
    }

    @Test func reportsEveryDimension() throws {
        let result = try #require(recommend(36, 28, 41))
        #expect(result.size == "M")
        #expect(result.fits[2].status == .above)
        #expect(result.fits[2].range == SizeRange(min: 37.5, max: 39.5))
        #expect(result.fits[2].position == 1)
        #expect(result.fits[0].position == 0.25)
    }

    @Test func saysWhenMeasurementsLieOutsideTheChart() {
        #expect(recommend(30, 24, 34)?.size == "XS")
        #expect(recommend(30, 24, 34)?.outOfChart == .below)
        #expect(recommend(50, 44, 52)?.size == "XL")
        #expect(recommend(50, 44, 52)?.outOfChart == .above)
        // On both sides: the larger overshoot decides.
        #expect(recommend(31, 30, 50)?.outOfChart == .above)
        #expect(recommend(25, 30, 46)?.outOfChart == .below)
    }

    @Test func prefersTheSmallerSizeOnATie() {
        let chart = chart(.inches, [("A", [.bust: 30...32]), ("B", [.bust: 34...36])])
        #expect(recommend(33, 28, 38, chart: chart)?.size == "A")
    }

    @Test func ignoresDimensionsTheChartDoesNotDefine() throws {
        let chart = chart(.inches, [("S", [.bust: 32...35]), ("M", [.bust: 36...39])])
        let result = try #require(recommend(37, 99, 99, chart: chart))
        #expect(result.size == "M")
        #expect(result.outOfChart == nil)
        #expect(result.fits.count == 1)
    }

    @Test func acceptsAChartInAnotherUnit() throws {
        let chart = chart(.centimeters, [("36", [.waist: 64...68]), ("38", [.waist: 68...72])])
        let result = try #require(recommend(36, 28, 38, chart: chart))
        #expect(result.size == "38")
        #expect(result.fits[0].range == SizeRange(min: 26.8, max: 28.3))
    }

    @Test func returnsNothingForAChartWithoutRanges() {
        #expect(recommend(36, 28, 38, chart: SizeChart(unit: .inches, rows: [])) == nil)
        #expect(recommend(36, 28, 38, chart: chart(.inches, [("S", [:])])) == nil)
    }

    @Test func splitsGapsInTheMiddleButKeepsTouchingRanges() {
        #expect(SizeChart.standardUS.resolved(in: .inches).map { $0.ranges[.bust]?.text } == [
            "32–33.5", "33.5–35.5", "35.5–37.5", "37.5–40.5", "40.5–43",
        ])
        let touching = chart(.centimeters, [("1", [.waist: 60...66]), ("2", [.waist: 64...70]), ("3", [.waist: 70...74])])
        #expect(touching.resolved(in: .centimeters) == touching.rows)
    }

    @Test func scoresDistanceInInches() {
        let m = SizeChart.standardUS.rows[2]
        #expect(score([.bust: 36, .waist: 28, .hips: 38], m, unit: .inches) == 9)
        #expect(score([.bust: 36, .waist: 28, .hips: 41], m, unit: .inches) == 4)
        let s = SizeChartRow(size: "S", ranges: [.bust: SizeRange(min: 80, max: 84.92)])
        #expect(abs(score([.bust: 90], s, unit: .centimeters) + 2) < 0.001)
    }
}
