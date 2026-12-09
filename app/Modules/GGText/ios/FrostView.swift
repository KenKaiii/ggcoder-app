internal import UIKit

/// The band behind a floating header or message box: a blur of the chat behind it that grows from
/// nothing at the band's content-side end to full at the screen's edge. It adds no colour of its
/// own, so the band is never darker than the chat it lies over. Touches pass through.
final class FrostView: UIView {
  /// The surface the band becomes under Reduce Transparency.
  var tint: UIColor = .clear { didSet { restyle() } }
  var fromBottom = false {
    didSet {
      guard oldValue != fromBottom else { return }
      ramped = .zero
      setNeedsLayout()
    }
  }

  // Only here for its backdrop layer, which can't be made any other way. Its material is stripped.
  private let blur = BackdropView(effect: UIBlurEffect(style: .regular))
  private var ramped = CGSize.zero
  private weak var edged: UIScrollView?
  private static let radius: CGFloat = 10
  // Blur strength along the band, from its content-side end (0) to the screen's edge (1).
  private static let ramp: [(at: CGFloat, strength: CGFloat)] = [(0, 0), (0.25, 0.08), (0.5, 0.3), (0.75, 0.62), (1, 1)]

  override init(frame: CGRect) {
    super.init(frame: frame)
    isUserInteractionEnabled = false
    isAccessibilityElement = false
    addSubview(blur)
    blur.settle = { [weak self] in self?.frost() }
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(refresh), name: UIAccessibility.reduceTransparencyStatusDidChangeNotification, object: nil)
    center.addObserver(self, selector: #selector(refresh), name: UIApplication.willEnterForegroundNotification, object: nil)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  deinit { NotificationCenter.default.removeObserver(self) }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    refresh()
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    blur.frame = bounds
    frost()
    quietSystemEdge()
  }

  @objc private func refresh() {
    ramped = .zero
    restyle()
    frost()
  }

  private func restyle() {
    let solid = UIAccessibility.isReduceTransparencyEnabled
    blur.isHidden = solid
    backgroundColor = solid ? tint : .clear
  }

  private var backdrop: CALayer? {
    blur.subviews.first { NSStringFromClass(type(of: $0.layer)).contains("Backdrop") }?.layer
  }

  /// Swaps the material's filters (blur, saturation, tint) for one blur whose radius follows the ramp.
  private func frost() {
    guard bounds.width > 0, bounds.height > 0 else { return }
    guard let backdrop else {
      blur.isHidden = true
      return
    }
    // The material's tint and dimming layers: these are what make a band read as dark.
    for view in blur.subviews where view.layer !== backdrop { view.alpha = 0 }
    let current = backdrop.filters?.first as? NSObject
    let ours = backdrop.filters?.count == 1 && current?.value(forKey: "name") as? String == "variableBlur"
    if ours, ramped == bounds.size { return }
    guard let filter = Self.variableBlur(), let mask = rampImage() else {
      blur.isHidden = true
      return
    }
    filter.setValue(Self.radius, forKey: "inputRadius")
    filter.setValue(mask, forKey: "inputMaskImage")
    filter.setValue(true, forKey: "inputNormalizeEdges")
    backdrop.filters = [filter]
    if let window { backdrop.setValue(window.traitCollection.displayScale, forKey: "scale") }
    ramped = bounds.size
  }

  private static func variableBlur() -> NSObject? {
    let make = NSSelectorFromString("filterWithType:")
    guard let type = NSClassFromString("CAFilter") as? NSObject.Type, type.responds(to: make) else { return nil }
    return type.perform(make, with: "variableBlur")?.takeUnretainedValue() as? NSObject
  }

  private func rampImage() -> CGImage? {
    let size = CGSize(width: 4, height: max(1, bounds.height.rounded()))
    let format = UIGraphicsImageRendererFormat()
    format.scale = 1
    format.opaque = false
    let colors = Self.ramp.map { UIColor.black.withAlphaComponent($0.strength).cgColor } as CFArray
    let stops = Self.ramp.map { $0.at }
    guard let gradient = CGGradient(colorsSpace: CGColorSpaceCreateDeviceRGB(), colors: colors, locations: stops) else { return nil }
    let inner = CGPoint(x: 0, y: fromBottom ? 0 : size.height)
    let outer = CGPoint(x: 0, y: fromBottom ? size.height : 0)
    return UIGraphicsImageRenderer(size: size, format: format).image { context in
      context.cgContext.drawLinearGradient(gradient, start: inner, end: outer, options: [.drawsBeforeStartLocation, .drawsAfterEndLocation])
    }.cgImage
  }

  // iOS 26's own scroll edge effect dims what it blurs, so the list this band lies over goes without it.
  private func quietSystemEdge() {
    guard #available(iOS 26.0, *), edged == nil, let list = nearestList() else { return }
    if fromBottom { list.bottomEdgeEffect.isHidden = true } else { list.topEdgeEffect.isHidden = true }
    edged = list
  }

  // The list this band lies over: the first one under the nearest ancestor that has one.
  private func nearestList() -> UIScrollView? {
    var host = superview
    while let view = host {
      if let found = firstList(in: view) { return found }
      host = view.superview
    }
    return nil
  }

  private func firstList(in view: UIView) -> UIScrollView? {
    if let found = view as? UICollectionView { return found }
    for child in view.subviews {
      if let found = firstList(in: child) { return found }
    }
    return nil
  }
}

private final class BackdropView: UIVisualEffectView {
  var settle: (() -> Void)?

  override func layoutSubviews() {
    super.layoutSubviews()
    settle?()
  }

  // The effect view rebuilds its material on a trait change, which would bring the tint back.
  override func traitCollectionDidChange(_ previous: UITraitCollection?) {
    settle?()
  }
}
