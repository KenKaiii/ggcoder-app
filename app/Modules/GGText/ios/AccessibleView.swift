internal import UIKit

/// A plain container whose accessibility is set from JavaScript.
final class AccessibleView: UIView {
  var onActivate: (() -> Void)? { didSet { setNeedsFocusUpdate() } }

  override func accessibilityActivate() -> Bool {
    guard let onActivate else { return false }
    onActivate()
    return true
  }

  // Keyboard focus: anything that can be pressed takes focus and shows the system halo.
  override var canBecomeFocused: Bool {
    onActivate != nil && isAccessibilityElement && !accessibilityTraits.contains(.notEnabled)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    focusEffect = UIFocusHaloEffect(roundedRect: bounds, cornerRadius: layer.cornerRadius, curve: .continuous)
  }

  override func pressesEnded(_ presses: Set<UIPress>, with event: UIPressesEvent?) {
    let keys: Set<UIKeyboardHIDUsage> = [.keyboardSpacebar, .keyboardReturnOrEnter]
    if isFocused, let onActivate, presses.contains(where: { $0.key.map { keys.contains($0.keyCode) } ?? false }) {
      onActivate()
      return
    }
    super.pressesEnded(presses, with: event)
  }
}
