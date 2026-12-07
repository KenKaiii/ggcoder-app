internal import UIKit

/// Follows the keyboard on the native side: the lift is a layer transform, set each frame the keyboard moves.
final class KeyboardDockView: UIView {
  var gap: CGFloat = 0 { didSet { update() } }

  private let marker = UIView()
  private var displayLink: CADisplayLink?
  private var lift: CGFloat = 0
  private var keyboardActive = false

  override init(frame: CGRect) {
    super.init(frame: frame)
    let center = NotificationCenter.default
    center.addObserver(self, selector: #selector(keyboardWillChange), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
    center.addObserver(self, selector: #selector(keyboardDidChange), name: UIResponder.keyboardDidChangeFrameNotification, object: nil)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  deinit {
    NotificationCenter.default.removeObserver(self)
    displayLink?.invalidate()
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    guard window != nil else { return }
    attachMarker()
    update()
  }

  // A zero-size view pinned to the keyboard's top edge: its presentation layer follows UIKit's keyboard animation.
  private func attachMarker() {
    guard marker.superview == nil, let root = window?.rootViewController?.view else { return }
    marker.isUserInteractionEnabled = false
    marker.isAccessibilityElement = false
    marker.translatesAutoresizingMaskIntoConstraints = false
    root.addSubview(marker)
    NSLayoutConstraint.activate([
      marker.leadingAnchor.constraint(equalTo: root.leadingAnchor),
      marker.topAnchor.constraint(equalTo: root.keyboardLayoutGuide.topAnchor),
      marker.widthAnchor.constraint(equalToConstant: 0),
      marker.heightAnchor.constraint(equalToConstant: 0),
    ])
    root.layoutIfNeeded()
  }

  private var keyboardInset: CGFloat {
    guard let root = marker.superview, root.window != nil else { return 0 }
    let top = (marker.layer.presentation() ?? marker.layer).position.y
    let bottom = root.bounds.maxY - root.safeAreaInsets.bottom
    return max(0, bottom - top)
  }

  // The marker's model value is the keyboard's final position; it is still moving while its presentation differs.
  private var isMoving: Bool {
    guard let presented = marker.layer.presentation() else { return false }
    return presented.position.y != marker.layer.position.y
  }

  fileprivate func update() {
    let inset = keyboardInset
    // The gap ramps in over the keyboard's first `gap` points; a step at zero would jump the composer at both ends.
    let ramp = gap > 0 ? min(1, inset / gap) : 0
    let next = -(inset + gap * ramp)
    guard next != lift else { return }
    lift = next
    CATransaction.begin()
    CATransaction.setDisableActions(true)
    layer.transform = CATransform3DMakeTranslation(0, next, 0)
    CATransaction.commit()
  }

  fileprivate func tick() {
    update()
    // Keep ticking past the end of the animation until the marker is still, so the last frame is the settled one.
    if !keyboardActive, !isMoving { stopTracking() }
  }

  @objc private func keyboardWillChange() {
    keyboardActive = true
    startTracking()
  }

  @objc private func keyboardDidChange() {
    keyboardActive = false
  }

  private func startTracking() {
    guard displayLink == nil else { return }
    let link = CADisplayLink(target: LinkTarget(owner: self), selector: #selector(LinkTarget.tick(_:)))
    // Match the keyboard's own rate on ProMotion; the default caps the link at 60 Hz.
    link.preferredFrameRateRange = CAFrameRateRange(minimum: 60, maximum: 120, preferred: 120)
    link.add(to: .main, forMode: .common)
    displayLink = link
  }

  private func stopTracking() {
    displayLink?.invalidate()
    displayLink = nil
  }
}

// CADisplayLink retains its target, so the link goes through a proxy that holds the view weakly.
private final class LinkTarget: NSObject {
  private weak var owner: KeyboardDockView?

  init(owner: KeyboardDockView) {
    self.owner = owner
  }

  @objc func tick(_ link: CADisplayLink) {
    guard let owner else {
      link.invalidate()
      return
    }
    owner.tick()
  }
}
