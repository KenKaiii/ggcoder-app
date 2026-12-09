internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridGlass: HybridGlassSpec {
  typealias AllowedChildrenType = Never

  let view = GlassView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var dark: Bool = true { didSet { view.dark = dark } }
  var radius: Double = -1 { didSet { view.radius = CGFloat(radius) } }
}
