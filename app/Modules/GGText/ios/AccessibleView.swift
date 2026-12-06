internal import UIKit

/// A plain container whose accessibility is set from JavaScript.
final class AccessibleView: UIView {
  var onActivate: (() -> Void)?

  override func accessibilityActivate() -> Bool {
    guard let onActivate else { return false }
    onActivate()
    return true
  }
}
