internal import UIKit

/// Draws a face's circles with Core Graphics at the screen's scale. JavaScript fits them inside the box.
final class DotCanvasView: UIView {
  var dots: [Double] = [] { didSet { setNeedsDisplay() } }

  override init(frame: CGRect) {
    super.init(frame: frame)
    backgroundColor = .clear
    isOpaque = false
    isUserInteractionEnabled = false
    contentMode = .redraw
  }

  required init?(coder: NSCoder) { nil }

  override func draw(_ rect: CGRect) {
    guard let g = UIGraphicsGetCurrentContext() else { return }
    var i = 0
    while i + 3 < dots.count {
      let rgb = UInt32(clamping: Int(dots[i + 3]))
      g.setFillColor(red: CGFloat((rgb >> 16) & 0xff) / 255, green: CGFloat((rgb >> 8) & 0xff) / 255, blue: CGFloat(rgb & 0xff) / 255, alpha: 1)
      let r = CGFloat(dots[i + 2])
      g.fillEllipse(in: CGRect(x: CGFloat(dots[i]) - r, y: CGFloat(dots[i + 1]) - r, width: r * 2, height: r * 2))
      i += 4
    }
  }
}
