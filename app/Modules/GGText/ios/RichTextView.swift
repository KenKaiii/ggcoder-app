internal import UIKit

/// A read-only, self-sizing UITextView: selection and links, no scrolling or editing.
final class RichTextView: UITextView, UITextViewDelegate {
  var onLink: ((String) -> Void)?
  var heat: UIColor = .systemOrange
  fileprivate var inkWords: [InkWord] = []
  fileprivate var inkLink: CADisplayLink?
  private var chipsView: MentionChipsView?
  /// Agents named in the text, drawn as chips behind their names.
  var chips: [MentionChip] = [] {
    didSet {
      if chips.isEmpty, chipsView == nil { return }
      let layer = chipsView ?? {
        let made = MentionChipsView(frame: bounds)
        made.textView = self
        insertSubview(made, at: 0)
        chipsView = made
        return made
      }()
      layer.chips = chips
    }
  }

  init() {
    super.init(frame: .zero, textContainer: nil)
    isEditable = false
    isScrollEnabled = false
    backgroundColor = .clear
    textContainerInset = .zero
    textContainer.lineFragmentPadding = 0
    dataDetectorTypes = []
    adjustsFontForContentSizeCategory = true
    delegate = self
    // Links take their colour from the run attributes.
    linkTextAttributes = [:]
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard let chipsView else { return }
    if chipsView.frame != bounds { chipsView.frame = bounds }
    // The text may have wrapped anew: the chips follow it.
    chipsView.setNeedsDisplay()
  }

  // Link taps on iOS 17+; older systems keep the default tap behaviour.
  @available(iOS 17.0, *)
  func textView(
    _ textView: UITextView, primaryActionFor textItem: UITextItem, defaultAction: UIAction
  ) -> UIAction? {
    guard case .link(let url) = textItem.content else { return defaultAction }
    let open = onLink
    return UIAction { _ in open?(url.absoluteString) }
  }
}

/// Streaming ink (desktop Studio.css ink-wipe and ink-cool): each added word wipes in left to right with
/// a soft edge over 420ms and cools from heat to its own colour over 900ms. It paints with TextKit 2
/// rendering attributes, so the text never lays out again.
extension RichTextView {
  fileprivate struct InkWord {
    let range: NSRange
    /** Each character's range, for the wipe's edge. */
    let chars: [NSRange]
    let start: CFTimeInterval
  }

  private static let wipeDuration: CFTimeInterval = 0.42
  private static let coolDuration: CFTimeInterval = 0.9
  private static let wipeCurve = Bezier(0.25, 0.6, 0.3, 1)
  private static let coolCurve = Bezier(0.22, 1, 0.36, 1)

  func inkIn(_ range: NSRange) {
    guard !UIAccessibility.isReduceMotionEnabled, textLayoutManager != nil, range.length > 0 else { return }
    let string = attributedText.string as NSString
    let now = CACurrentMediaTime()
    var chars: [NSRange] = []
    var emoji = false
    let flush = {
      if !chars.isEmpty, !emoji {
        let first = chars[0], last = chars[chars.count - 1]
        self.inkWords.append(InkWord(range: NSRange(location: first.location, length: NSMaxRange(last) - first.location), chars: chars, start: now))
      }
      chars = []
      emoji = false
    }
    string.enumerateSubstrings(in: range, options: .byComposedCharacterSequences) { piece, charRange, _, _ in
      guard let piece else { return }
      if piece.allSatisfy(\.isWhitespace) { return flush() }
      // An emoji draws in its own colours, so a colour wipe can't touch it: it lands as it is.
      if piece.unicodeScalars.contains(where: { $0.properties.isEmojiPresentation || ($0.properties.isEmoji && $0.value > 0x238C) }) { emoji = true }
      chars.append(charRange)
    }
    flush()
    guard !inkWords.isEmpty else { return }
    startInkLink()
    paintInk()
  }

  /// The text changed past `kept`: words that reached past it are gone with it.
  func dropInk(after kept: Int) {
    inkWords.removeAll { NSMaxRange($0.range) > kept }
    if inkWords.isEmpty { stopInkLink() }
  }

  /// New text without new words (a restyle): the live words are painted again at once.
  func repaintInk() {
    if !inkWords.isEmpty { paintInk() }
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    if window == nil { stopInkLink() } else if !inkWords.isEmpty { startInkLink() }
  }

  private func startInkLink() {
    guard inkLink == nil, window != nil else { return }
    let link = CADisplayLink(target: InkLinkTarget(owner: self), selector: #selector(InkLinkTarget.tick(_:)))
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 30, maximum: 120, preferred: 60)
    link.add(to: .main, forMode: .common)
    inkLink = link
  }

  private func stopInkLink() {
    inkLink?.invalidate()
    inkLink = nil
  }

  fileprivate func paintInk() {
    let now = CACurrentMediaTime()
    let text = attributedText ?? NSAttributedString()
    let length = text.length
    var live: [InkWord] = []
    for word in inkWords {
      guard NSMaxRange(word.range) <= length else { continue }
      let age = now - word.start
      if age >= Self.coolDuration {
        setInkColor(nil, for: word.range)
        continue
      }
      live.append(word)
      let cool = Self.coolCurve.at(age / Self.coolDuration)
      let wipe = Self.wipeCurve.at(min(1, age / Self.wipeDuration))
      // The desktop's gradient: solid to 33.4%, clear at 55%, 300% wide, swept from 100% to 0.
      let edge = 2 * wipe - 0.35
      let count = Double(word.chars.count)
      if wipe >= 1 {
        let base = text.attribute(.foregroundColor, at: word.range.location, effectiveRange: nil) as? UIColor ?? textColor ?? .label
        setInkColor(mixInk(heat, base, cool, alpha: 1), for: word.range)
        continue
      }
      for (k, char) in word.chars.enumerated() {
        let u = (Double(k) + 0.5) / count
        let alpha = min(1, max(0, (edge - u) / 0.65))
        let base = text.attribute(.foregroundColor, at: char.location, effectiveRange: nil) as? UIColor ?? textColor ?? .label
        setInkColor(mixInk(heat, base, cool, alpha: alpha), for: char)
      }
    }
    inkWords = live
    if live.isEmpty { stopInkLink() }
    // Rendering attributes don't redraw on their own: the text's fragment views draw again.
    redrawText(in: self)
  }

  private func redrawText(in view: UIView) {
    for child in view.subviews {
      child.setNeedsDisplay()
      redrawText(in: child)
    }
  }

  // Without TextKit 2 (iOS has no TextKit 1 temporary attributes) the text simply lands as it is.
  private func setInkColor(_ color: UIColor?, for range: NSRange) {
    guard let manager = textLayoutManager, let content = manager.textContentManager else { return }
    let documentStart = manager.documentRange.location
    guard let start = content.location(documentStart, offsetBy: range.location),
          let end = content.location(start, offsetBy: range.length),
          let textRange = NSTextRange(location: start, end: end) else { return }
    if let color {
      manager.addRenderingAttribute(.foregroundColor, value: color, for: textRange)
    } else {
      manager.removeRenderingAttribute(.foregroundColor, for: textRange)
    }
  }

  /// `heat` cooled `amount` of the way to `base`, at `alpha` of the base's own opacity.
  private func mixInk(_ heat: UIColor, _ base: UIColor, _ amount: Double, alpha: Double) -> UIColor {
    var (hr, hg, hb, ha): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
    var (br, bg, bb, ba): (CGFloat, CGFloat, CGFloat, CGFloat) = (0, 0, 0, 0)
    heat.getRed(&hr, green: &hg, blue: &hb, alpha: &ha)
    base.getRed(&br, green: &bg, blue: &bb, alpha: &ba)
    let t = CGFloat(amount)
    return UIColor(red: hr + (br - hr) * t, green: hg + (bg - hg) * t, blue: hb + (bb - hb) * t, alpha: ba * CGFloat(alpha))
  }
}

/// A CSS cubic-bezier timing curve: the eased progress at time `x` in 0…1.
private struct Bezier {
  let x1: Double, y1: Double, x2: Double, y2: Double
  init(_ x1: Double, _ y1: Double, _ x2: Double, _ y2: Double) {
    self.x1 = x1; self.y1 = y1; self.x2 = x2; self.y2 = y2
  }

  private func curve(_ t: Double, _ a: Double, _ b: Double) -> Double {
    let u = 1 - t
    return 3 * u * u * t * a + 3 * u * t * t * b + t * t * t
  }

  func at(_ x: Double) -> Double {
    if x <= 0 { return 0 }
    if x >= 1 { return 1 }
    var lo = 0.0, hi = 1.0, t = x
    for _ in 0..<24 {
      t = (lo + hi) / 2
      if curve(t, x1, x2) < x { lo = t } else { hi = t }
    }
    return curve(t, y1, y2)
  }
}

// CADisplayLink retains its target, so the link goes through a proxy that holds the view weakly.
private final class InkLinkTarget: NSObject {
  private weak var owner: RichTextView?
  init(owner: RichTextView) { self.owner = owner }

  @objc func tick(_ link: CADisplayLink) {
    guard let owner else { return link.invalidate() }
    owner.paintInk()
  }
}
