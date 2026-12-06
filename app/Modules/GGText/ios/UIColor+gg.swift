internal import UIKit

extension UIColor {
  /// A 0xRRGGBBAA number from JavaScript, or nil when it isn't one.
  static func gg(_ value: Double?) -> UIColor? {
    guard let value, let rgba = UInt32(exactly: value) else { return nil }
    return UIColor(
      red: CGFloat((rgba >> 24) & 0xff) / 255,
      green: CGFloat((rgba >> 16) & 0xff) / 255,
      blue: CGFloat((rgba >> 8) & 0xff) / 255,
      alpha: CGFloat(rgba & 0xff) / 255)
  }
}
