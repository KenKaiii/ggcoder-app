internal import UIKit

/// An agent named in a reply, drawn as a chip: its face and name on a rounded wash (desktop .md-mention).
/// The name stays real text, so it selects, copies and reads aloud; the chip and face paint behind it.
struct MentionChip {
  let range: NSRange
  /// The face's circles in a 16-point box (DotCanvas's numbers).
  let dots: [Double]
  let face: CGFloat
  let padLeft: CGFloat
  let height: CGFloat
  let radius: CGFloat
  /// The middle of the name's glyphs, above its baseline.
  let middle: CGFloat
  let background: UIColor

  /// Desktop sizes at its 13pt chat text: 24 tall, a 16 face 4 in, 4 before the name, 6 after it.
  /// Here they follow the run's font, from the phone's 15pt reading size.
  static func text(
    _ name: String, attributes: [NSAttributedString.Key: Any], dots: [Double], background: UIColor, at location: Int
  ) -> (NSAttributedString, MentionChip) {
    var attrs = attributes
    let base = attrs[.font] as? UIFont ?? .systemFont(ofSize: 15)
    let font = UIFont.systemFont(ofSize: base.pointSize, weight: .medium)
    attrs[.font] = font
    let k = font.pointSize / 15
    let face = (16 * k).rounded()
    let padLeft = 4 * k
    // A no-break space before the name stretches to make the face's room and keeps it on the name's line.
    let lead = "\u{00A0}"
    let leadWidth = (lead as NSString).size(withAttributes: [.font: font]).width
    let text = NSMutableAttributedString(string: lead + name, attributes: attrs)
    text.addAttribute(.kern, value: padLeft + face + 4 * k - leadWidth, range: NSRange(location: 0, length: 1))
    let tail = (text.string as NSString).rangeOfComposedCharacterSequence(at: text.length - 1)
    text.addAttribute(.kern, value: 6 * k, range: tail)
    let chip = MentionChip(
      range: NSRange(location: location, length: text.length), dots: dots, face: face, padLeft: padLeft,
      height: (24 * k).rounded(), radius: 4, middle: (font.ascender + font.descender) / 2, background: background)
    return (text, chip)
  }
}

/// Paints a text view's chips behind its text, where TextKit 2 laid their names out.
final class MentionChipsView: UIView {
  var chips: [MentionChip] = [] { didSet { setNeedsDisplay() } }
  weak var textView: UITextView?

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
    isOpaque = false
    isUserInteractionEnabled = false
    contentMode = .redraw
  }

  required init?(coder: NSCoder) { nil }

  override func draw(_ rect: CGRect) {
    guard let textView, let manager = textView.textLayoutManager, let content = manager.textContentManager,
          let g = UIGraphicsGetCurrentContext() else { return }
    let inset = textView.textContainerInset
    let documentStart = manager.documentRange.location
    for chip in chips {
      guard let start = content.location(documentStart, offsetBy: chip.range.location),
            let end = content.location(start, offsetBy: chip.range.length),
            let range = NSTextRange(location: start, end: end) else { continue }
      manager.ensureLayout(for: range)
      var first = true
      manager.enumerateTextSegments(in: range, type: .standard, options: []) { _, frame, baseline, _ in
        let middle = inset.top + frame.minY + baseline - chip.middle
        let box = CGRect(x: inset.left + frame.minX, y: middle - chip.height / 2, width: frame.width, height: chip.height)
        g.setFillColor(chip.background.cgColor)
        g.addPath(UIBezierPath(roundedRect: box, cornerRadius: chip.radius).cgPath)
        g.fillPath()
        if first { drawFace(chip, in: g, x: box.minX + chip.padLeft, y: middle - chip.face / 2) }
        first = false
        return true
      }
    }
  }

  private func drawFace(_ chip: MentionChip, in g: CGContext, x: CGFloat, y: CGFloat) {
    let k = chip.face / 16
    var i = 0
    while i + 3 < chip.dots.count {
      let rgb = UInt32(clamping: Int(chip.dots[i + 3]))
      g.setFillColor(red: CGFloat((rgb >> 16) & 0xff) / 255, green: CGFloat((rgb >> 8) & 0xff) / 255, blue: CGFloat(rgb & 0xff) / 255, alpha: 1)
      let r = CGFloat(chip.dots[i + 2]) * k
      g.fillEllipse(in: CGRect(x: x + CGFloat(chip.dots[i]) * k - r, y: y + CGFloat(chip.dots[i + 1]) * k - r, width: r * 2, height: r * 2))
      i += 4
    }
  }
}
