internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridAccessible: HybridAccessibleSpec {
  typealias AllowedChildrenType = any View

  let view = AccessibleView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var isElement = false { didSet { view.isAccessibilityElement = isElement } }
  var label: String? { didSet { view.accessibilityLabel = label } }
  var hint: String? { didSet { view.accessibilityHint = hint } }
  var value: String? { didSet { applyValue() } }
  var role: AccessibleRole = .none { didSet { applyTraits() } }
  var selected = false { didSet { applyTraits() } }
  var disabled = false { didSet { applyTraits() } }
  var expanded: Bool? { didSet { applyValue() } }
  var hidden = false { didSet { view.accessibilityElementsHidden = hidden } }
  var modal = false {
    didSet {
      view.accessibilityViewIsModal = modal
      if modal != oldValue { UIAccessibility.post(notification: .screenChanged, argument: modal ? view : nil) }
    }
  }
  var onActivate: (any Callback<(), Void>)? {
    didSet {
      let callback = onActivate
      view.onActivate = callback.map { cb in { cb.callAndForget() } }
    }
  }

  private func applyTraits() {
    var traits = role.traits
    if selected { traits.insert(.selected) }
    if disabled { traits.insert(.notEnabled) }
    view.accessibilityTraits = traits
  }

  private func applyValue() {
    // A fold's state is spoken as its value, as UIKit's own disclosure rows do.
    let fold = expanded.map { $0 ? "Expanded" : "Collapsed" }
    view.accessibilityValue = [value, fold].compactMap { $0 }.joined(separator: ", ").nilIfEmpty
  }
}

private extension String {
  var nilIfEmpty: String? { isEmpty ? nil : self }
}
