internal import UIKit

/// Follows the keyboard on the native side: the lift is a layer transform, animated with the keyboard's
/// own duration and curve so Core Animation moves both in the same frames. A tap anywhere outside the
/// dock puts the keyboard away when it belongs to an input inside the dock.
final class KeyboardDockView: UIView {
  var gap: CGFloat = 0 { didSet { settle() } }
  /// The list runs under the dock: it is inset by the dock's height too, not just the keyboard's lift.
  var under = false {
    didSet {
      // The list may not be in the tree yet when this is set: cover what's there, and look again at the next layout.
      coveredHeight = -1
      coveredList = nil
      cover(-lift)
      setNeedsLayout()
    }
  }

  private let marker = UIView()
  private var lift: CGFloat = 0
  private var generation = 0
  private var coveredHeight: CGFloat = -1
  private weak var coveredList: UICollectionView?
  // On the window, beside every other gesture: it never waits for one (a selectable text view's
  // double tap, say) to fail, and it cancels nothing, so the tap still reaches what's under it.
  private lazy var outsideTap: UITapGestureRecognizer = {
    let tap = UITapGestureRecognizer(target: self, action: #selector(tappedOutside))
    tap.cancelsTouchesInView = false
    tap.delaysTouchesEnded = false
    tap.delegate = outsideTapRules
    return tap
  }()
  private lazy var outsideTapRules = OutsideTapRules(dock: self)
  private weak var list: UICollectionView?
  /// Told of every tap outside the dock, typing or not (an open question minimises).
  var onTapOutside: (() -> Void)?

  override init(frame: CGRect) {
    super.init(frame: frame)
    NotificationCenter.default.addObserver(self, selector: #selector(keyboardWillChange(_:)), name: UIResponder.keyboardWillChangeFrameNotification, object: nil)
  }

  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }

  override func didMoveToWindow() {
    super.didMoveToWindow()
    outsideTap.view?.removeGestureRecognizer(outsideTap)
    guard let window else { return }
    window.addGestureRecognizer(outsideTap)
    attachMarker()
    settle()
    GGProbe.shared.start(self) // GGPROBE
  }

  // A taller or shorter dock (a second line, a question's card) moves the list's resting edge with it.
  override func layoutSubviews() {
    super.layoutSubviews()
    letDragsPutKeyboardAway(in: self)
    guard under else { return }
    // A list that arrived after the dock (a session that was still opening) is covered as soon as it's found.
    guard let list = dockedList() else {
      coveredHeight = -1
      return
    }
    guard abs(bounds.height - coveredHeight) >= 0.5 || list !== coveredList else { return }
    coveredHeight = bounds.height
    coveredList = list
    cover(-lift)
  }

  fileprivate var focusedInput: UIView? { firstResponder(in: self) }

  // Scrolling the dock's own lists (an open question's options) puts the keyboard away, so what it
  // covered can be read. Not the field itself: dragging in the text you're typing keeps the keyboard.
  private func letDragsPutKeyboardAway(in view: UIView) {
    for child in view.subviews {
      if child is UITextView || child is UITextField { continue }
      if let scroll = child as? UIScrollView, scroll.keyboardDismissMode == .none { scroll.keyboardDismissMode = .onDrag }
      letDragsPutKeyboardAway(in: child)
    }
  }

  private func firstResponder(in view: UIView) -> UIView? {
    if view.isFirstResponder { return view }
    for child in view.subviews {
      if let found = firstResponder(in: child) { return found }
    }
    return nil
  }

  @objc private func tappedOutside() {
    _ = focusedInput?.resignFirstResponder()
    onTapOutside?()
  }


  // A zero-size view pinned to the keyboard's top edge: where the keyboard rests when nothing is animating.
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

  // The gap ramps in over the keyboard's first `gap` points; a step at zero would jump the composer at both ends.
  private func liftFor(inset: CGFloat) -> CGFloat {
    let ramp = gap > 0 ? min(1, inset / gap) : 0
    return -(inset + gap * ramp)
  }

  // Applies the resting position without animation (first layout, a new gap, a change UIKit doesn't animate).
  private func settle() {
    guard let root = marker.superview, root.window != nil else { return }
    root.layoutIfNeeded()
    let inset = max(0, root.bounds.maxY - root.safeAreaInsets.bottom - marker.frame.minY)
    apply(liftFor(inset: inset), duration: 0, curve: 0)
  }

  // The keyboard's end frame as an inset over the safe area. An undocked keyboard doesn't reach the bottom
  // edge; the keyboard layout guide ignores it, and so does this.
  private func inset(forKeyboard endFrame: CGRect) -> CGFloat? {
    guard let root = marker.superview, let window = root.window else { return nil }
    let frame = root.convert(endFrame, from: window.screen.coordinateSpace)
    if frame.isEmpty || frame.maxY < root.bounds.maxY - 1 { return 0 }
    return max(0, root.bounds.maxY - root.safeAreaInsets.bottom - frame.minY)
  }

  @objc private func keyboardWillChange(_ note: Notification) {
    let info = note.userInfo ?? [:]
    guard let endFrame = (info[UIResponder.keyboardFrameEndUserInfoKey] as? NSValue)?.cgRectValue,
          let inset = inset(forKeyboard: endFrame) else { return settle() }
    let duration = (info[UIResponder.keyboardAnimationDurationUserInfoKey] as? NSNumber)?.doubleValue ?? 0
    let curve = (info[UIResponder.keyboardAnimationCurveUserInfoKey] as? NSNumber)?.uintValue ?? 0
    apply(liftFor(inset: inset), duration: duration, curve: curve)
  }

  private func apply(_ next: CGFloat, duration: TimeInterval, curve: UInt) {
    guard next != lift || duration == 0 else { return }
    lift = next
    generation += 1
    let transform = CATransform3DMakeTranslation(0, next, 0)
    guard duration > 0 else {
      CATransaction.begin()
      CATransaction.setDisableActions(true)
      layer.removeAnimation(forKey: "transform")
      layer.transform = transform
      CATransaction.commit()
      cover(-next)
      return
    }
    let current = generation
    // The keyboard's curve (7 is UIKit's private keyboard spring) makes this the keyboard's own motion.
    UIView.animate(withDuration: duration, delay: 0, options: [UIView.AnimationOptions(rawValue: curve << 16), .beginFromCurrentState, .allowUserInteraction]) {
      self.layer.transform = transform
      self.cover(-next)
    } completion: { [weak self] finished in
      // Lands exactly on the guide once the keyboard rests, in case its end frame was approximate.
      guard let self, finished, self.generation == current else { return }
      self.settle()
    }
  }
}

extension KeyboardDockView {
  // The list this dock sits under: the first collection view beside it, found again if it was replaced.
  private func dockedList() -> UICollectionView? {
    guard let parent = superview else { return nil }
    if let list, list.window != nil, list.isDescendant(of: parent) { return list }
    list = firstList(in: parent)
    // Scrolling the chat puts the keyboard away, as in Messages.
    if let list, list.keyboardDismissMode == .none { list.keyboardDismissMode = .onDrag }
    return list
  }

  private func firstList(in view: UIView) -> UICollectionView? {
    if view === self { return nil }
    if let found = view as? UICollectionView { return found }
    for child in view.subviews {
      if let found = firstList(in: child) { return found }
    }
    return nil
  }

  /// Insets the list under the lifted dock by the lift, so its newest rows stay above the box. A list
  /// pinned to its newest row re-aligns as it lays out; one scrolled back slides by the change.
  fileprivate func cover(_ lifted: CGFloat) {
    guard let list = dockedList() else { return }
    let amount = lifted + (under ? bounds.height : 0)
    let old = list.contentInset.bottom
    guard abs(amount - old) >= 0.5 else { return }
    let maximum = max(0, list.contentSize.height - list.bounds.height + amount)
    let target = min(maximum, max(0, list.contentOffset.y + amount - old))
    // A smaller inset clamps the offset as it's set, and the shift would then count twice: move first.
    if amount < old { list.contentOffset.y = target }
    list.contentInset.bottom = amount
    list.verticalScrollIndicatorInsets.bottom = amount
    list.contentOffset.y = target
    list.layoutIfNeeded()
  }
}

/// When the outside tap counts: while the dock's own input has the keyboard or someone listens for it,
/// only for touches outside the dock, and always alongside other gestures.
private final class OutsideTapRules: NSObject, UIGestureRecognizerDelegate {
  private weak var dock: KeyboardDockView?

  init(dock: KeyboardDockView) {
    self.dock = dock
  }

  func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    return dock?.focusedInput != nil || dock?.onTapOutside != nil
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldReceive touch: UITouch) -> Bool {
    guard let dock, let view = touch.view else { return true }
    return !view.isDescendant(of: dock)
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
    return true
  }
}

// GGPROBE: temporary scroll recorder, here to catch a jump on a real phone that the Simulator doesn't
// show. It keeps the last frames of where each visible row sat on screen and writes them to
// tmp/ggscroll.log when scrolling stops or the app leaves the screen. Remove with its start() call.
final class GGProbe: NSObject {
  static let shared = GGProbe()
  weak var dock: KeyboardDockView?
  private var link: CADisplayLink?
  private var lines: [String] = []
  private var last = ""
  private var dirty = false
  private var quietFrames = 0
  private let stamp: DateFormatter = {
    let f = DateFormatter()
    f.dateFormat = "HH:mm:ss.SSS"
    return f
  }()
  func start(_ dock: KeyboardDockView) {
    self.dock = dock
    lines.append("\(stamp.string(from: Date())) OPEN")
    dirty = true
    guard link == nil else { return }
    let l = CADisplayLink(target: self, selector: #selector(tick))
    l.add(to: .main, forMode: .common)
    link = l
    NotificationCenter.default.addObserver(self, selector: #selector(flush), name: UIApplication.willResignActiveNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(away), name: UIApplication.didEnterBackgroundNotification, object: nil)
    NotificationCenter.default.addObserver(self, selector: #selector(back), name: UIApplication.willEnterForegroundNotification, object: nil)
    flush()
  }
  @objc private func away() { lines.append("\(stamp.string(from: Date())) BACKGROUND"); dirty = true; flush() }
  @objc private func back() { lines.append("\(stamp.string(from: Date())) FOREGROUND"); dirty = true }
  @objc private func tick() {
    guard let dock, let list = dock.ggprobeList() else { return }
    let rows = list.indexPathsForVisibleItems.sorted().compactMap { ip -> String? in
      guard let a = list.layoutAttributesForItem(at: ip) else { return nil }
      return String(format: "%d:%.1f:%.1f", ip.item, a.frame.minY - list.contentOffset.y, a.frame.height)
    }.joined(separator: ",")
    let line = String(format: "off=%.1f size=%.1f inset=%.1f w=%.0f h=%.0f n=%d trk=%d dec=%d rows=%@", list.contentOffset.y, list.contentSize.height, list.contentInset.bottom, list.bounds.width, list.bounds.height, list.numberOfItems(inSection: 0), list.isTracking ? 1 : 0, list.isDecelerating ? 1 : 0, rows)
    if line != last {
      last = line
      lines.append("\(stamp.string(from: Date())) \(line)")
      if lines.count > 9000 { lines.removeFirst(3000) }
      dirty = true
      quietFrames = 0
    } else if dirty {
      quietFrames += 1
      if quietFrames > 40 { flush() }
    }
  }
  @objc func flush() {
    guard dirty else { return }
    dirty = false
    quietFrames = 0
    let text = lines.joined(separator: "\n")
    let path = NSTemporaryDirectory() + "ggscroll.log"
    DispatchQueue.global(qos: .utility).async { try? text.write(toFile: path, atomically: true, encoding: .utf8) }
  }
}
extension KeyboardDockView {
  func ggprobeList() -> UICollectionView? { superview.flatMap { ggprobeFirst(in: $0) } }
  private func ggprobeFirst(in view: UIView) -> UICollectionView? {
    if let found = view as? UICollectionView { return found }
    for child in view.subviews { if let f = ggprobeFirst(in: child) { return f } }
    return nil
  }
}
