internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridFrost: HybridFrostSpec {
  typealias AllowedChildrenType = Never

  let view = FrostView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var tint: Double = 0 { didSet { view.tint = UIColor.gg(tint) ?? .clear } }
  var fromBottom: Bool = false { didSet { view.fromBottom = fromBottom } }
}
