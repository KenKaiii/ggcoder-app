internal import UIKit

/// How a RichText view styles its runs.
struct RichTextStyle {
  var fontSize: CGFloat
  var lineHeightMultiple: CGFloat
  var color: UIColor
  var linkColor: UIColor
  var codeBackground: UIColor
  var monoFont: String?
}

extension TextRun {
  func attributes(_ style: RichTextStyle) -> [NSAttributedString.Key: Any] {
    let size = style.fontSize * CGFloat(scale > 0 ? scale : 1)
    // Dynamic Type: scale with the user's text size setting.
    let scaled = UIFontMetrics(forTextStyle: .body).scaledValue(for: size)
    var font: UIFont
    if code {
      font = MonoFont.font(asset: style.monoFont, size: scaled * 0.92)
    } else {
      font = .systemFont(ofSize: scaled, weight: bold ? .semibold : .regular)
      if italic, let d = font.fontDescriptor.withSymbolicTraits(.traitItalic) {
        font = UIFont(descriptor: d, size: scaled)
      }
    }
    let paragraph = NSMutableParagraphStyle()
    let multiple = leading.map { CGFloat($0) } ?? style.lineHeightMultiple
    if multiple > 0 {
      let line = scaled * multiple
      paragraph.minimumLineHeight = line
      paragraph.maximumLineHeight = line
    }
    paragraph.lineBreakMode = .byWordWrapping
    if let gapBefore { paragraph.paragraphSpacingBefore = CGFloat(gapBefore) }
    if let indent {
      paragraph.headIndent = CGFloat(indent)
      paragraph.firstLineHeadIndent = CGFloat(firstIndent ?? indent)
      // A list marker, then a tab to where the item's text starts.
      paragraph.tabStops = [NSTextTab(textAlignment: .left, location: CGFloat(indent))]
      paragraph.defaultTabInterval = 8
    }
    var attrs: [NSAttributedString.Key: Any] = [
      .font: font,
      .foregroundColor: UIColor.gg(color) ?? style.color,
      .paragraphStyle: paragraph,
    ]
    if let heading { attrs[.accessibilityTextHeadingLevel] = NSNumber(value: Int(heading)) }
    if code { attrs[.backgroundColor] = style.codeBackground }
    if strike { attrs[.strikethroughStyle] = NSUnderlineStyle.single.rawValue }
    if let link, let url = URL(string: link) {
      attrs[.link] = url
      attrs[.foregroundColor] = style.linkColor
      attrs[.underlineStyle] = NSUnderlineStyle.single.rawValue
    }
    return attrs
  }
}
