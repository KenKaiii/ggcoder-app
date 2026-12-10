internal import NitroLayout
internal import NitroModules
internal import NitroUIRenderer
internal import UIKit

final class HybridRichText: HybridRichTextSpec {
  typealias AllowedChildrenType = Never

  let view = RichTextPool.take()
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

  var ink = false
  var heatColor: Double = 0 { didSet { view.heat = .gg(heatColor) ?? .systemOrange } }
  private var hasText = false

  func afterUpdate() throws {
    guard needsText else { return }
    guard fontSize.isFinite, fontSize > 0 else { throw RuntimeError("fontSize must be positive.") }
    let style = RichTextStyle(
      fontSize: fontSize, lineHeightMultiple: lineHeightMultiple,
      color: .gg(color) ?? .label, linkColor: .gg(linkColor) ?? .link,
      codeBackground: .gg(codeBackground) ?? .clear, monoFont: monoFont)
    let text = NSMutableAttributedString()
    var chips: [MentionChip] = []
    for run in runs {
      if let face = run.face, !run.text.isEmpty {
        let (name, chip) = MentionChip.text(
          run.text, attributes: run.attributes(style), dots: face, background: style.codeBackground, at: text.length)
        text.append(name)
        chips.append(chip)
      } else {
        text.append(NSAttributedString(string: run.text, attributes: run.attributes(style)))
      }
    }
    let old = view.attributedText?.string ?? ""
    view.attributedText = text
    view.chips = chips
    // Only new text inks: a new view's whole text, or what follows the part the old text shares.
    let kept = hasText ? sharedPrefixLength(old as NSString, text.string as NSString) : 0
    view.dropInk(after: kept)
    if ink, text.length > kept {
      view.inkIn(NSRange(location: kept, length: text.length - kept))
    } else {
      view.repaintInk()
    }
    hasText = true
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

/// How many UTF-16 units two strings share from the start.
private func sharedPrefixLength(_ a: NSString, _ b: NSString) -> Int {
  let count = min(a.length, b.length)
  var i = 0
  while i < count, a.character(at: i) == b.character(at: i) { i += 1 }
  // Never split a surrogate pair.
  if i > 0, i < count, UTF16.isLeadSurrogate(a.character(at: i - 1)) { i -= 1 }
  return i
}

/// Text views made ahead of time. Making one takes about a millisecond, and a reply entering the chat
/// needs several at once; taken from here, that cost is paid while the app is idle instead.
enum RichTextPool {
  private static let capacity = 24
  private static var spare: [RichTextView] = []
  private static var observer: CFRunLoopObserver?

  static func take() -> RichTextView {
    let view = spare.popLast() ?? RichTextView()
    refill()
    return view
  }

  /// Tops the pool up, two views each time the main run loop is about to sleep.
  private static func refill() {
    guard observer == nil, spare.count < capacity else { return }
    let made = CFRunLoopObserverCreateWithHandler(kCFAllocatorDefault, CFRunLoopActivity.beforeWaiting.rawValue, true, 0) { _, _ in
      for _ in 0..<2 where spare.count < capacity { spare.append(RichTextView()) }
      guard spare.count >= capacity, let done = observer else { return }
      CFRunLoopRemoveObserver(CFRunLoopGetMain(), done, .commonModes)
      observer = nil
    }
    observer = made
    CFRunLoopAddObserver(CFRunLoopGetMain(), made, .commonModes)
  }
}
