internal import Foundation
internal import NitroModules
internal import UIKit

final class HybridViewer: HybridViewerSpec {
  static func show(images: [String], titles: [String], index: Double) throws -> any Promise<Void> {
    guard !images.isEmpty else { throw RuntimeError("There's no image to show.") }
    var decoded: [UIImage] = []
    for src in images {
      guard src.hasPrefix("data:image/"), let comma = src.firstIndex(of: ","),
            let data = Data(base64Encoded: String(src[src.index(after: comma)...]), options: .ignoreUnknownCharacters),
            let image = UIImage(data: data) else {
        throw RuntimeError("This image is damaged.")
      }
      decoded.append(image)
    }
    let names = decoded.indices.map { i in i < titles.count && !titles[i].isEmpty ? titles[i] : "Image \(i + 1)" }
    let start = max(0, min(decoded.count - 1, Int(index)))
    let promise = Promise_void.pending()
    DispatchQueue.main.async {
      guard let presenter = UIApplication.shared.ggPresenter else {
        promise.reject(error: RuntimeError("There's no window to show the image in."))
        return
      }
      let screen = ImageViewerController(images: decoded, titles: names, index: start) { promise.resolve() }
      presenter.present(screen, animated: true)
    }
    return promise
  }
}

/// Full screen images, as in Photos: swipe between them, pinch or double-tap to zoom, and drag one
/// down (or up) to put it away. A tap shows or hides the keys.
private final class ImageViewerController: UIViewController, UIScrollViewDelegate, UIGestureRecognizerDelegate {
  private let images: [UIImage]
  private let titles: [String]
  private var index: Int
  private var onClose: (() -> Void)?
  private let backdrop = UIView()
  private let pager = UIScrollView()
  private var pages: [ZoomPage] = []
  private let counter = UILabel()
  private let closeKey = UIButton(type: .system)
  private let shareKey = UIButton(type: .system)
  private lazy var drag = UIPanGestureRecognizer(target: self, action: #selector(dragged(_:)))
  private var laidOutWidth: CGFloat = 0
  private var keysHidden = false

  init(images: [UIImage], titles: [String], index: Int, onClose: @escaping () -> Void) {
    self.images = images
    self.titles = titles
    self.index = index
    self.onClose = onClose
    super.init(nibName: nil, bundle: nil)
    modalPresentationStyle = .overFullScreen
    modalTransitionStyle = .crossDissolve
    modalPresentationCapturesStatusBarAppearance = true
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  override var prefersStatusBarHidden: Bool { true }

  override func viewDidLoad() {
    super.viewDidLoad()
    view.backgroundColor = .clear
    view.accessibilityViewIsModal = true
    backdrop.backgroundColor = .black
    view.addSubview(backdrop)

    pager.isPagingEnabled = true
    pager.isDirectionalLockEnabled = true
    pager.showsHorizontalScrollIndicator = false
    pager.showsVerticalScrollIndicator = false
    pager.contentInsetAdjustmentBehavior = .never
    pager.delegate = self
    view.addSubview(pager)
    for (i, image) in images.enumerated() {
      let page = ZoomPage(image: image)
      page.isAccessibilityElement = true
      page.accessibilityLabel = titles[i]
      page.accessibilityTraits = .image
      pager.addSubview(page)
      pages.append(page)
    }

    let config = UIImage.SymbolConfiguration(pointSize: 17, weight: .semibold)
    closeKey.setImage(UIImage(systemName: "xmark", withConfiguration: config), for: .normal)
    closeKey.accessibilityLabel = "Close"
    closeKey.addTarget(self, action: #selector(closeTapped), for: .touchUpInside)
    shareKey.setImage(UIImage(systemName: "square.and.arrow.up", withConfiguration: config), for: .normal)
    shareKey.accessibilityLabel = "Share"
    shareKey.addTarget(self, action: #selector(shareTapped), for: .touchUpInside)
    for key in [closeKey, shareKey] {
      key.tintColor = .white
      key.backgroundColor = UIColor(white: 0.15, alpha: 0.7)
      key.layer.cornerRadius = 22
      view.addSubview(key)
    }
    counter.textColor = .white
    counter.font = .monospacedDigitSystemFont(ofSize: 15, weight: .semibold)
    counter.textAlignment = .center
    counter.isHidden = images.count < 2
    view.addSubview(counter)
    updateCounter()

    drag.delegate = self
    view.addGestureRecognizer(drag)
    // A sideways drag pages and a zoomed image pans; a drag down is the close's first.
    pager.panGestureRecognizer.require(toFail: drag)
    for page in pages { page.panGestureRecognizer.require(toFail: drag) }
    let tap = UITapGestureRecognizer(target: self, action: #selector(tapped))
    for page in pages { tap.require(toFail: page.doubleTap) }
    view.addGestureRecognizer(tap)
  }

  override func viewDidLayoutSubviews() {
    super.viewDidLayoutSubviews()
    let bounds = view.bounds
    backdrop.frame = bounds
    pager.frame = bounds
    for (i, page) in pages.enumerated() {
      page.frame = CGRect(x: CGFloat(i) * bounds.width, y: 0, width: bounds.width, height: bounds.height)
    }
    pager.contentSize = CGSize(width: bounds.width * CGFloat(pages.count), height: bounds.height)
    if laidOutWidth != bounds.width {
      laidOutWidth = bounds.width
      pager.contentOffset = CGPoint(x: CGFloat(index) * bounds.width, y: 0)
    }
    let safe = view.safeAreaInsets
    let top = max(safe.top, 12) + 4
    closeKey.frame = CGRect(x: 16, y: top, width: 44, height: 44)
    shareKey.frame = CGRect(x: bounds.width - 60, y: top, width: 44, height: 44)
    counter.frame = CGRect(x: 72, y: top, width: bounds.width - 144, height: 44)
  }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    guard isBeingDismissed || presentingViewController == nil else { return }
    onClose?()
    onClose = nil
  }

  override func accessibilityPerformEscape() -> Bool {
    dismiss(animated: true)
    return true
  }

  private var page: ZoomPage? { pages.indices.contains(index) ? pages[index] : nil }

  private func updateCounter() {
    counter.text = "\(index + 1) of \(images.count)"
  }

  func scrollViewDidScroll(_ scrollView: UIScrollView) {
    guard scrollView === pager, pager.bounds.width > 0 else { return }
    let next = max(0, min(pages.count - 1, Int((pager.contentOffset.x / pager.bounds.width).rounded())))
    guard next != index else { return }
    pages[index].zoomOut(animated: false)
    index = next
    updateCounter()
  }

  @objc private func closeTapped() { dismiss(animated: true) }

  @objc private func shareTapped() {
    let share = UIActivityViewController(activityItems: [images[index]], applicationActivities: nil)
    share.popoverPresentationController?.sourceView = shareKey
    present(share, animated: true)
  }

  @objc private func tapped() {
    keysHidden.toggle()
    UIView.animate(withDuration: 0.2) { self.setKeys(alpha: self.keysHidden ? 0 : 1) }
  }

  private func setKeys(alpha: CGFloat) {
    for key in [closeKey, shareKey, counter] { key.alpha = alpha }
  }

  // A drag down (or up) puts it away, but only at its whole size: zoomed in, a drag moves around the image.
  func gestureRecognizerShouldBegin(_ gestureRecognizer: UIGestureRecognizer) -> Bool {
    guard gestureRecognizer === drag, let page else { return true }
    if page.isZoomed { return false }
    let v = drag.velocity(in: view)
    return abs(v.y) > abs(v.x)
  }

  func gestureRecognizer(_ gestureRecognizer: UIGestureRecognizer, shouldRecognizeSimultaneouslyWith other: UIGestureRecognizer) -> Bool {
    false
  }

  @objc private func dragged(_ pan: UIPanGestureRecognizer) {
    guard let page else { return }
    let moved = pan.translation(in: view)
    let progress = min(1, abs(moved.y) / (view.bounds.height * 0.4))
    switch pan.state {
    case .changed:
      // Follows the finger, shrinking a little, as the screen behind shows through.
      let scale = 1 - progress * 0.25
      page.imageView.transform = CGAffineTransform(translationX: moved.x / scale, y: moved.y / scale).scaledBy(x: scale, y: scale)
      backdrop.alpha = 1 - progress
      setKeys(alpha: keysHidden ? 0 : 1 - min(1, progress * 3))
    case .ended, .cancelled:
      let speed = pan.velocity(in: view).y
      // A flick back toward the middle keeps it open.
      let flickedBack = abs(speed) > 300 && (speed > 0) != (moved.y > 0)
      let away = pan.state == .ended && !flickedBack && (abs(moved.y) > 110 || abs(speed) > 900)
      if away {
        let down = abs(speed) > 300 ? speed > 0 : moved.y >= 0
        let distance = view.bounds.height
        UIView.animate(withDuration: 0.22, delay: 0, options: [.curveEaseOut]) {
          page.imageView.transform = page.imageView.transform.translatedBy(x: 0, y: down ? distance : -distance)
          self.backdrop.alpha = 0
          self.setKeys(alpha: 0)
        } completion: { _ in
          self.dismiss(animated: false)
        }
      } else {
        UIView.animate(withDuration: 0.35, delay: 0, usingSpringWithDamping: 0.85, initialSpringVelocity: 0, options: [.allowUserInteraction]) {
          page.imageView.transform = .identity
          self.backdrop.alpha = 1
          self.setKeys(alpha: self.keysHidden ? 0 : 1)
        }
      }
    default:
      break
    }
  }
}

/// One image, fitted to the screen and centred, that zooms.
private final class ZoomPage: UIScrollView, UIScrollViewDelegate {
  let imageView: UIImageView
  let doubleTap = UITapGestureRecognizer()
  private var fittedTo: CGSize = .zero

  init(image: UIImage) {
    imageView = UIImageView(image: image)
    super.init(frame: .zero)
    delegate = self
    showsVerticalScrollIndicator = false
    showsHorizontalScrollIndicator = false
    contentInsetAdjustmentBehavior = .never
    decelerationRate = .fast
    bouncesZoom = true
    imageView.contentMode = .scaleAspectFit
    addSubview(imageView)
    doubleTap.numberOfTapsRequired = 2
    doubleTap.addTarget(self, action: #selector(doubleTapped(_:)))
    addGestureRecognizer(doubleTap)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  var isZoomed: Bool { zoomScale > minimumZoomScale + 0.01 }

  override func layoutSubviews() {
    super.layoutSubviews()
    guard bounds.size != fittedTo, bounds.width > 0, bounds.height > 0, let image = imageView.image else { return }
    fittedTo = bounds.size
    zoomScale = 1
    let fit = min(bounds.width / image.size.width, bounds.height / image.size.height)
    imageView.frame = CGRect(x: 0, y: 0, width: image.size.width * fit, height: image.size.height * fit)
    contentSize = imageView.frame.size
    minimumZoomScale = 1
    // Up to the image's own pixels, and never less than 3×.
    maximumZoomScale = max(3, (1 / fit) * image.scale / max(1, traitCollection.displayScale) * 2)
    centre()
  }

  func zoomOut(animated: Bool) {
    if isZoomed { setZoomScale(minimumZoomScale, animated: animated) }
  }

  private func centre() {
    let x = max(0, (bounds.width - contentSize.width) / 2)
    let y = max(0, (bounds.height - contentSize.height) / 2)
    contentInset = UIEdgeInsets(top: y, left: x, bottom: y, right: x)
  }

  func viewForZooming(in scrollView: UIScrollView) -> UIView? { imageView }

  func scrollViewDidZoom(_ scrollView: UIScrollView) { centre() }

  @objc private func doubleTapped(_ tap: UITapGestureRecognizer) {
    if isZoomed {
      setZoomScale(minimumZoomScale, animated: true)
      return
    }
    let point = tap.location(in: imageView)
    let scale = min(maximumZoomScale, 2.5)
    let size = CGSize(width: bounds.width / scale, height: bounds.height / scale)
    zoom(to: CGRect(x: point.x - size.width / 2, y: point.y - size.height / 2, width: size.width, height: size.height), animated: true)
  }
}
