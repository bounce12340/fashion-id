import SwiftUI

/// All motion of the app. Rules: only where it explains a change or answers a touch, under 0.3 seconds,
/// never on something that is seen all the time, and without movement when the user has turned on Reduce Motion.
extension Animation {
    /// Something appears or is replaced: starts fast, so it feels immediate.
    static let appear = timingCurve(0.23, 1, 0.32, 1, duration: 0.25)
    static let press = timingCurve(0.23, 1, 0.32, 1, duration: 0.16)
    static let recolor = easeOut(duration: 0.15)
    /// Something moves on screen: a spring without bounce, which can be redirected at any time.
    static let move = smooth(duration: 0.4)
}

/// Comes into place from slightly smaller, and only fades when leaving. SwiftUI replaces it with a fade for Reduce Motion.
struct SettleTransition: Transition {
    func body(content: Content, phase: TransitionPhase) -> some View {
        content
            .scaleEffect(phase == .willAppear ? 0.97 : 1)
            .opacity(phase.isIdentity ? 1 : 0)
    }
}

extension Transition where Self == SettleTransition {
    static var settle: SettleTransition { SettleTransition() }
}

/// For cards, tiles and chips: they give way a little under the finger.
struct PressableButtonStyle: ButtonStyle {
    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .opacity(isEnabled ? 1 : 0.5)
            .pressFeedback(configuration.isPressed)
    }
}

extension ButtonStyle where Self == PressableButtonStyle {
    static var pressable: PressableButtonStyle { PressableButtonStyle() }
}

extension View {
    func pressFeedback(_ isPressed: Bool) -> some View { modifier(PressFeedback(isPressed: isPressed)) }
}

private struct PressFeedback: ViewModifier {
    let isPressed: Bool
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    func body(content: Content) -> some View {
        content
            .scaleEffect(isPressed && !reduceMotion ? 0.97 : 1)
            .opacity(isPressed ? 0.8 : 1)
            .animation(.press, value: isPressed)
    }
}
