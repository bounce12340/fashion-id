import CoreTransferable
import FashionIDCore
import Foundation

/// A try-on result for the share sheet, always as JPEG because every app accepts that.
struct SharedPicture: Transferable {
    let data: Data

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .jpeg) { try await ImageProcessing.jpeg(from: $0.data, maxPixel: 4096, quality: 0.95) }
            .suggestedFileName("fashion-id-try-on.jpg")
    }
}

struct ProfileExport: Transferable {
    let profile: Profile

    static var transferRepresentation: some TransferRepresentation {
        DataRepresentation(exportedContentType: .json) { try $0.profile.exportJSON(at: Date()) }
            .suggestedFileName("fashion-id.json")
    }
}
