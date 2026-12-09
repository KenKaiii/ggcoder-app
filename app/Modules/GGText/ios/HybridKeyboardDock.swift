internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridKeyboardDock: HybridKeyboardDockSpec {
  typealias AllowedChildrenType = any View

  let view = KeyboardDockView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var gap: Double = 0 { didSet { view.gap = CGFloat(gap) } }
  var under: Bool = false { didSet { view.under = under } }
}
