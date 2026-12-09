internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridDotCanvas: HybridDotCanvasSpec {
  typealias AllowedChildrenType = Never

  let view = DotCanvasView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var dots: [Double] = [] { didSet { view.dots = dots } }
}
