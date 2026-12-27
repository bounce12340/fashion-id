import Photos

enum PhotoLibrary {
    struct NotAllowed: Error {}

    /// Adds a picture to the user's library. The app can only add, not read.
    static func save(_ image: Data) async throws {
        let status = await PHPhotoLibrary.requestAuthorization(for: .addOnly)
        guard status == .authorized || status == .limited else { throw NotAllowed() }
        try await PHPhotoLibrary.shared().performChanges {
            PHAssetCreationRequest.forAsset().addResource(with: .photo, data: image, options: nil)
        }
    }
}
