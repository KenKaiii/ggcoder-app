internal import UIKit

extension UIImage {
  /// JPEG at most `maxSide` px on the long side, for a prompt attachment.
  func ggJPEGAttachment(maxSide: CGFloat, quality: CGFloat) -> Data? {
    let longest = max(size.width, size.height)
    let scale = longest > maxSide ? maxSide / longest : 1
    let target = CGSize(width: (size.width * scale).rounded(), height: (size.height * scale).rounded())
    let format = UIGraphicsImageRendererFormat.default()
    format.scale = 1
    let resized = UIGraphicsImageRenderer(size: target, format: format).image { _ in
      draw(in: CGRect(origin: .zero, size: target))
    }
    return resized.jpegData(compressionQuality: quality)
  }
}
