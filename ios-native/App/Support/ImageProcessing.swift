import CoreGraphics
import Foundation
import ImageIO
import UIKit
import UniformTypeIdentifiers

/// Works on encoded pictures with ImageIO, which never holds the full-size bitmap of a large photo in memory.
enum ImageProcessing {
    struct UnreadableImage: Error {}

    /// Longest side of the photos that are stored and uploaded.
    static let photoSize = 1600

    /// An upright JPEG without metadata (such as the place it was taken), not larger than `maxPixel`.
    static func jpeg(from data: Data, maxPixel: Int = photoSize, quality: Double = 0.85) async throws -> Data {
        try await Task.detached(priority: .userInitiated) {
            let image = try flatten(downsample(CGImageSourceCreateWithData(data as CFData, nil), maxPixel: maxPixel))
            let output = NSMutableData()
            guard let destination = CGImageDestinationCreateWithData(output, UTType.jpeg.identifier as CFString, 1, nil) else {
                throw UnreadableImage()
            }
            CGImageDestinationAddImage(destination, image, [kCGImageDestinationLossyCompressionQuality: quality] as CFDictionary)
            guard CGImageDestinationFinalize(destination) else { throw UnreadableImage() }
            return output as Data
        }.value
    }

    /// A picture for the screen.
    static func preview(of source: ImageSource, maxPixel: Int) async throws -> UIImage {
        try await Task.detached(priority: .userInitiated) {
            let encoded: CGImageSource? = switch source {
            case .data(let data): CGImageSourceCreateWithData(data as CFData, nil)
            case .file(let url): CGImageSourceCreateWithURL(url as CFURL, nil)
            }
            return UIImage(cgImage: try downsample(encoded, maxPixel: maxPixel))
        }.value
    }

    private static func downsample(_ source: CGImageSource?, maxPixel: Int) throws -> CGImage {
        let options = [
            kCGImageSourceCreateThumbnailFromImageAlways: true,
            kCGImageSourceCreateThumbnailWithTransform: true,
            kCGImageSourceShouldCacheImmediately: true,
            kCGImageSourceThumbnailMaxPixelSize: maxPixel,
        ] as [CFString: Any]
        guard let source, let image = CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary) else {
            throw UnreadableImage()
        }
        return image
    }

    /// JPEG has no transparency; without this, transparent areas of a garment picture would turn black.
    private static func flatten(_ image: CGImage) throws -> CGImage {
        let area = CGRect(x: 0, y: 0, width: image.width, height: image.height)
        guard
            let context = CGContext(
                data: nil, width: image.width, height: image.height, bitsPerComponent: 8, bytesPerRow: 0,
                space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.noneSkipLast.rawValue
            )
        else { throw UnreadableImage() }
        context.setFillColor(CGColor(red: 1, green: 1, blue: 1, alpha: 1))
        context.fill(area)
        context.draw(image, in: area)
        guard let result = context.makeImage() else { throw UnreadableImage() }
        return result
    }
}

enum ImageSource: Hashable, Sendable {
    case data(Data)
    case file(URL)
}
