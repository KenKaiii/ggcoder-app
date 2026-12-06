internal import CoreText
internal import UIKit

/// The code font: an imported .ttf from the app's asset catalog, else the system monospace.
enum MonoFont {
  private static var descriptors: [String: CTFontDescriptor] = [:]

  static func font(asset: String?, size: CGFloat) -> UIFont {
    guard let asset else { return .monospacedSystemFont(ofSize: size, weight: .regular) }
    if descriptors[asset] == nil,
      let data = NSDataAsset(name: asset)?.data,
      let descriptor = CTFontManagerCreateFontDescriptorFromData(data as CFData)
    {
      descriptors[asset] = descriptor
    }
    guard let descriptor = descriptors[asset] else {
      return .monospacedSystemFont(ofSize: size, weight: .regular)
    }
    return CTFontCreateWithFontDescriptor(descriptor, size, nil) as UIFont
  }
}
