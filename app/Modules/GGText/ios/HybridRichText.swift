internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridRichText: HybridRichTextSpec {
  typealias AllowedChildrenType = Never

  let view = RichTextView()
  let layoutNode = LayoutNode()
  weak var parentReference: (any HybridViewSpec)?
  var gestureRecognizers: [any HybridGestureRecognizerSpec] = []
  private let measurer: Measurer
  private var needsText = true

  override init() throws {
    measurer = Measurer(view: view)
    try super.init()
    NLSetMeasureCallback(layoutNode.ref, Unmanaged.passUnretained(measurer).toOpaque()) {
      context, width, widthMode, height, heightMode in
      let measurer = Unmanaged<Measurer>.fromOpaque(context!).takeUnretainedValue()
      return measurer.measure(width, widthMode, height, heightMode)
    }
  }

  var runs: [TextRun] = [] { didSet { needsText = true } }
  var fontSize: Double = 16 { didSet { needsText = true } }
  var lineHeightMultiple: Double = 0 { didSet { needsText = true } }
  var color: Double = 0x0000_00ff { didSet { needsText = true } }
  var linkColor: Double = 0x0000_00ff { didSet { needsText = true } }
  var codeBackground: Double = 0x0000_0010 { didSet { needsText = true } }
  var monoFont: String? { didSet { needsText = true } }
  var selectable = true {
    didSet { view.isSelectable = selectable }
  }
  var numberOfLines: Double = 0 {
    didSet {
      view.textContainer.maximumNumberOfLines = Int(max(0, numberOfLines))
      view.textContainer.lineBreakMode = numberOfLines > 0 ? .byTruncatingTail : .byWordWrapping
      needsText = true
    }
  }
  var onLinkPress: (any Callback<(String), Void>)? {
    didSet {
      let callback = onLinkPress
      view.onLink = callback.map { cb in { url in cb.callAndForget(url) } }
    }
  }

  func afterUpdate() throws {
    guard needsText else { return }
    guard fontSize.isFinite, fontSize > 0 else { throw RuntimeError("fontSize must be positive.") }
    let style = RichTextStyle(
      fontSize: fontSize, lineHeightMultiple: lineHeightMultiple,
      color: .gg(color) ?? .label, linkColor: .gg(linkColor) ?? .link,
      codeBackground: .gg(codeBackground) ?? .clear, monoFont: monoFont)
    let text = NSMutableAttributedString()
    for run in runs {
      text.append(NSAttributedString(string: run.text, attributes: run.attributes(style)))
    }
    view.attributedText = text
    needsText = false
    NLMarkDirty(layoutNode.ref)
  }

  /// Sizes the text view for the layout engine; kept apart so the C callback holds no strong cycle.
  final class Measurer {
    unowned let view: RichTextView
    init(view: RichTextView) { self.view = view }

    func measure(_ width: Float, _ widthMode: NLConstraintMode, _ height: Float, _ heightMode: NLConstraintMode) -> NLSize {
      let w = widthMode == NLMeasureUndefined ? CGFloat.greatestFiniteMagnitude : CGFloat(width)
      let fit = view.sizeThatFits(CGSize(width: w, height: .greatestFiniteMagnitude))
      var mw = Float(ceil(fit.width))
      var mh = Float(ceil(fit.height))
      if widthMode == NLMeasureExactly { mw = width } else if widthMode == NLMeasureAtMost { mw = min(mw, width) }
      if heightMode == NLMeasureExactly { mh = height } else if heightMode == NLMeasureAtMost { mh = min(mh, height) }
      return NLSize(width: mw, height: mh)
    }
  }
}
