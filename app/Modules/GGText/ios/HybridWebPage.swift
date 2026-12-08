internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridWebPage: HybridWebPageSpec {
  typealias AllowedChildrenType = Never

  let view = WebPageView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []

  override init() throws {
    try super.init()
  }

  var html: String = "" { didSet { view.load(html) } }
  var scrollEnabled = false { didSet { view.scrollEnabled = scrollEnabled } }
  var onContentHeight: (any Callback<(Double), Void>)? {
    didSet {
      let callback = onContentHeight
      view.onHeight = callback.map { cb in { height in cb.callAndForget(height) } }
    }
  }
}
