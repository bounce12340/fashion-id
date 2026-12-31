import SwiftUI

/// Brand colors. Text on them keeps a contrast of at least 4.5:1; use `gold` only on black.
extension Color {
    static let ivory = Color(red: 250 / 255, green: 250 / 255, blue: 247 / 255)
    static let ink = Color(red: 26 / 255, green: 26 / 255, blue: 26 / 255)
    static let gold = Color(red: 201 / 255, green: 168 / 255, blue: 76 / 255)
    /// Gold that is dark enough for text on white or ivory.
    static let goldText = Color(red: 125 / 255, green: 99 / 255, blue: 32 / 255)
    static let hairline = Color(red: 232 / 255, green: 232 / 255, blue: 228 / 255)
    static let mutedText = Color(red: 102 / 255, green: 102 / 255, blue: 96 / 255)
    static let mutedOnInk = Color(red: 154 / 255, green: 154 / 255, blue: 148 / 255)
    static let errorText = Color(red: 194 / 255, green: 59 / 255, blue: 42 / 255)
}

extension ShapeStyle where Self == Color {
    static var ivory: Color { .ivory }
    static var ink: Color { .ink }
    static var gold: Color { .gold }
    static var goldText: Color { .goldText }
    static var hairline: Color { .hairline }
    static var mutedText: Color { .mutedText }
    static var mutedOnInk: Color { .mutedOnInk }
    static var errorText: Color { .errorText }
}

/// The one main action of a screen.
struct MainButtonStyle: ButtonStyle {
    var background = Color.ink
    var foreground = Color.ivory

    @Environment(\.isEnabled) private var isEnabled

    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .font(.headline)
            .multilineTextAlignment(.center)
            .frame(maxWidth: .infinity, minHeight: 28)
            .padding(.vertical, 12)
            .padding(.horizontal, 20)
            .foregroundStyle(isEnabled ? foreground : .mutedText)
            .background(isEnabled ? background : .hairline, in: .rect(cornerRadius: 14))
            // White on ivory would not look like a button without an edge.
            .overlay { RoundedRectangle(cornerRadius: 14).strokeBorder(.hairline, lineWidth: background == .white ? 1 : 0) }
            .contentShape(.rect)
            .pressFeedback(configuration.isPressed)
    }
}

extension ButtonStyle where Self == MainButtonStyle {
    static var main: MainButtonStyle { MainButtonStyle() }
    /// For black screens.
    static var mainOnInk: MainButtonStyle { MainButtonStyle(background: .gold, foreground: .ink) }
}

extension View {
    func card(_ background: Color = .white) -> some View {
        padding(16)
            .frame(maxWidth: .infinity, alignment: .leading)
            .background(background, in: .rect(cornerRadius: 16))
            .overlay { RoundedRectangle(cornerRadius: 16).strokeBorder(.hairline, lineWidth: background == .white ? 1 : 0) }
    }

    /// A form or list on the ivory page color.
    func ivoryForm() -> some View {
        scrollContentBackground(.hidden).background(.ivory)
    }

    /// An alert that only informs. It is shown while `message` is not nil.
    func notice(_ message: Binding<String?>, title: String? = nil, close: String) -> some View {
        alert(title ?? message.wrappedValue ?? "", isPresented: message.isPresent()) {
            Button(close, role: .cancel) {}
        } message: {
            if title != nil { Text(message.wrappedValue ?? "") }
        }
    }
}

extension Binding {
    /// True while there is a value; setting it to false clears the value.
    @MainActor
    func isPresent<Wrapped: Sendable>() -> Binding<Bool> where Value == Wrapped? {
        Binding<Bool> { wrappedValue != nil } set: { if !$0 { wrappedValue = nil } }
    }
}
