internal import UIKit

/// A control's surface in the system's glass (iOS 26's Liquid Glass): the chat shows through the
/// header keys and the message box, as it does in the system's own bars. Before iOS 26 it is a thin
/// material. Reduce Transparency is the system's to honour: it makes the glass opaque itself.
final class GlassView: UIView {
  var dark = true { didSet { restyle() } }
  /// Negative: a capsule.
  var radius: CGFloat = -1 { didSet { restyle() } }

  private let surface = UIVisualEffectView(effect: nil)

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    addSubview(surface)
    if #available(iOS 26.0, *) {
      surface.effect = UIGlassEffect(style: .regular)
    } else {
      surface.effect = UIBlurEffect(style: .systemThinMaterial)
      surface.clipsToBounds = true
    }
    restyle()
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  override func layoutSubviews() {
    super.layoutSubviews()
    surface.frame = bounds
    restyle()
  }

  private func restyle() {
    surface.overrideUserInterfaceStyle = dark ? .dark : .light
    let capsule = radius < 0
    if #available(iOS 26.0, *) {
      surface.cornerConfiguration = capsule ? .capsule() : .corners(radius: .fixed(Double(radius)))
    } else {
      surface.layer.cornerRadius = capsule ? bounds.height / 2 : radius
      surface.layer.cornerCurve = .continuous
    }
  }
}
