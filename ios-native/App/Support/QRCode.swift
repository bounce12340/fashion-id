import CoreImage.CIFilterBuiltins
import UIKit

enum QRCode {
    /// One pixel per module; scale it up with `.interpolation(.none)`.
    static func image(for text: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator()
        filter.message = Data(text.utf8)
        filter.correctionLevel = "M"
        guard let code = filter.outputImage, let image = CIContext().createCGImage(code, from: code.extent) else { return nil }
        return UIImage(cgImage: image)
    }
}
