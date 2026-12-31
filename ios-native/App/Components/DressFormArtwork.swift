import SwiftUI

/// Welcome artwork: a dress form with measuring lines.
struct DressFormArtwork: View {
    /// Heights of the bust, waist and hip lines, with half the width of the form there.
    private static let measureLines: [(y: CGFloat, half: CGFloat)] = [(112, 42), (156, 29), (200, 46)]
    private static let size = CGSize(width: 300, height: 320)

    var body: some View {
        Canvas { context, available in
            let scale = min(available.width / Self.size.width, available.height / Self.size.height)
            context.translateBy(
                x: (available.width - Self.size.width * scale) / 2, y: (available.height - Self.size.height * scale) / 2
            )
            context.scaleBy(x: scale, y: scale)

            context.stroke(circle(150, 160, 132), with: .color(.gold.opacity(0.25)))
            context.fill(circle(150, 160, 112), with: .color(.white.opacity(0.05)))

            let outline = StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round)
            context.fill(torso, with: .color(.white.opacity(0.08)))
            context.stroke(torso, with: .color(.gold), style: outline)
            context.stroke(stand, with: .color(.gold), style: outline)
            context.stroke(Path(ellipseIn: CGRect(x: 138, y: 41, width: 24, height: 10)), with: .color(.gold), style: outline)

            for (y, half) in Self.measureLines {
                var tape = Path()
                tape.move(to: CGPoint(x: 150 - half, y: y))
                tape.addQuadCurve(to: CGPoint(x: 150 + half, y: y), control: CGPoint(x: 150, y: y + 12))
                context.stroke(tape, with: .color(.ivory), style: StrokeStyle(lineWidth: 1.5, dash: [4, 4]))
                var pointer = Path()
                pointer.move(to: CGPoint(x: 158 + half, y: y))
                pointer.addLine(to: CGPoint(x: 232, y: y))
                context.stroke(pointer, with: .color(.ivory.opacity(0.4)))
                context.fill(circle(236, y, 4), with: .color(.gold))
            }
        }
        .accessibilityHidden(true)
    }

    private func circle(_ x: CGFloat, _ y: CGFloat, _ radius: CGFloat) -> Path {
        Path(ellipseIn: CGRect(x: x - radius, y: y - radius, width: 2 * radius, height: 2 * radius))
    }

    private var stand: Path {
        Path { path in
            path.move(to: CGPoint(x: 150, y: 236))
            path.addLine(to: CGPoint(x: 150, y: 278))
            path.move(to: CGPoint(x: 122, y: 284))
            path.addQuadCurve(to: CGPoint(x: 178, y: 284), control: CGPoint(x: 150, y: 270))
        }
    }

    private var torso: Path {
        /// Control point and end point of each curve, from the left side of the neck down and up to the right side.
        let curves: [(CGFloat, CGFloat, CGFloat, CGFloat)] = [
            (139, 74, 124, 78), (106, 82, 104, 96), (104, 112, 111, 126), (121, 142, 121, 156), (120, 170, 109, 184),
            (102, 198, 106, 226), (128, 238, 150, 238), (172, 238, 194, 226), (198, 198, 191, 184), (180, 170, 179, 156),
            (179, 142, 189, 126), (196, 112, 196, 96), (194, 82, 176, 78), (161, 74, 161, 66),
        ]
        return Path { path in
            path.move(to: CGPoint(x: 139, y: 48))
            path.addLine(to: CGPoint(x: 139, y: 66))
            for (controlX, controlY, x, y) in curves {
                path.addQuadCurve(to: CGPoint(x: x, y: y), control: CGPoint(x: controlX, y: controlY))
            }
            path.addLine(to: CGPoint(x: 161, y: 48))
        }
    }
}
