import FashionIDCore
import PhotosUI
import SwiftUI

/// Shows a picture from this device, decoded off the main thread at the size that is needed.
struct LocalImage: View {
    let source: ImageSource
    /// Longest side in pixels.
    let maxPixel: Int
    var contentMode = ContentMode.fill
    var onFailure: () -> Void = {}

    @State private var image: UIImage?

    var body: some View {
        Color.hairline
            .overlay {
                if let image { Image(uiImage: image).resizable().aspectRatio(contentMode: contentMode) }
            }
            .clipped()
            .task(id: source) {
                image = try? await ImageProcessing.preview(of: source, maxPixel: maxPixel)
                if image == nil, !Task.isCancelled { onFailure() }
            }
    }
}

/// Opens the system photo picker, which needs no permission: the app only receives the chosen photo.
/// The photo arrives upright, scaled down and without metadata.
struct PhotoPickerButton<Label: View>: View {
    /// Throws when the photo could not be stored.
    let onPick: (Data) async throws -> Void
    @ViewBuilder let label: (_ isLoading: Bool) -> Label

    @Environment(AppModel.self) private var app
    @State private var isPicking = false
    @State private var selection: PhotosPickerItem?
    @State private var isLoading = false
    @State private var problem: String?

    var body: some View {
        Button { isPicking = true } label: { label(isLoading) }
            .disabled(isLoading)
            .photosPicker(isPresented: $isPicking, selection: $selection, matching: .images)
            .onChange(of: selection) { _, item in
                guard let item else { return }
                selection = nil
                Task { await load(item) }
            }
            .notice($problem, close: app.strings[.commonClose])
    }

    private func load(_ item: PhotosPickerItem) async {
        isLoading = true
        defer { isLoading = false }
        // The original may have to be fetched from iCloud first.
        guard
            let original = try? await item.loadTransferable(type: Data.self),
            let photo = try? await ImageProcessing.jpeg(from: original)
        else {
            problem = app.strings[.photosPickFailed]
            return
        }
        do { try await onPick(photo) } catch { problem = app.strings[.photosSaveFailed] }
    }
}

/// One profile photo: an empty frame to tap, or the photo with a button to remove it.
struct PhotoSlotView: View {
    let slot: PhotoSlot
    let photo: ImageSource?
    let onPick: (Data) async throws -> Void
    let onRemove: () async -> Void

    @Environment(AppModel.self) private var app

    var body: some View {
        let t = app.strings
        VStack(spacing: 8) {
            PhotoPickerButton(onPick: onPick) { isLoading in
                ZStack {
                    if let photo {
                        LocalImage(source: photo, maxPixel: 600)
                    } else {
                        Color.white
                        Image(systemName: "plus").font(.title2).foregroundStyle(.goldText)
                    }
                    if isLoading { ProgressView().padding(12).background(.white.opacity(0.9), in: .circle) }
                }
                .aspectRatio(3 / 4, contentMode: .fit)
                .clipShape(.rect(cornerRadius: 12))
                .overlay {
                    RoundedRectangle(cornerRadius: 12)
                        .strokeBorder(.mutedOnInk, style: StrokeStyle(lineWidth: 1, dash: photo == nil ? [5, 4] : []))
                }
                .contentShape(.rect)
            }
            .buttonStyle(.plain)
            .accessibilityLabel(t.label(slot))
            .accessibilityAddTraits(photo == nil ? [] : .isSelected)

            Text(t.label(slot)).font(.subheadline.weight(.medium)).accessibilityHidden(true)
            Button(t[.photosRemove]) { Task { await onRemove() } }
                .font(.footnote)
                .frame(minHeight: 32)
                .accessibilityLabel("\(t[.photosRemove]) \(t.label(slot))")
                .opacity(photo == nil ? 0 : 1)
                .disabled(photo == nil)
                .accessibilityHidden(photo == nil)
        }
        .frame(maxWidth: .infinity)
    }
}
