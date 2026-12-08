internal import UIKit
internal import WebKit

/// A WKWebView for static pages: no page JavaScript, no navigation away, links open in the browser.
final class WebPageView: UIView, WKNavigationDelegate {
  var onHeight: ((Double) -> Void)?
  private let web: WKWebView
  private var html: String?
  private var measuredWidth: CGFloat = 0

  override init(frame: CGRect) {
    let config = WKWebViewConfiguration()
    config.defaultWebpagePreferences.allowsContentJavaScript = false
    config.websiteDataStore = .nonPersistent()
    config.dataDetectorTypes = []
    config.allowsInlineMediaPlayback = false
    config.mediaTypesRequiringUserActionForPlayback = .all
    web = WKWebView(frame: .zero, configuration: config)
    super.init(frame: frame)
    web.isOpaque = false
    web.backgroundColor = .clear
    web.scrollView.backgroundColor = .clear
    web.scrollView.isScrollEnabled = false
    web.scrollView.bounces = false
    web.scrollView.contentInsetAdjustmentBehavior = .never
    web.allowsLinkPreview = false
    web.allowsBackForwardNavigationGestures = false
    web.navigationDelegate = self
    clipsToBounds = true
    addSubview(web)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not supported") }

  var scrollEnabled: Bool {
    get { web.scrollView.isScrollEnabled }
    set { web.scrollView.isScrollEnabled = newValue }
  }

  func load(_ next: String) {
    guard next != html else { return }
    html = next
    measuredWidth = 0
    web.loadHTMLString(next, baseURL: nil)
  }

  override func layoutSubviews() {
    super.layoutSubviews()
    web.frame = bounds
    // A new width reflows the page, so its height is measured again.
    if bounds.width > 0, abs(bounds.width - measuredWidth) > 0.5, !web.isLoading {
      measure()
    }
  }

  private func measure() {
    measuredWidth = bounds.width
    // Runs in the app's own content world: page scripts stay off.
    web.evaluateJavaScript(
      "Math.ceil(document.documentElement.getBoundingClientRect().height)", in: nil, in: .defaultClient
    ) { [weak self] result in
      guard let self else { return }
      let height: Double
      if case .success(let value) = result, let number = value as? NSNumber {
        height = number.doubleValue
      } else {
        height = Double(self.web.scrollView.contentSize.height)
      }
      if height > 0 { self.onHeight?(height) }
    }
  }

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    measure()
  }

  func webView(
    _ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
    decisionHandler: @escaping (WKNavigationActionPolicy) -> Void
  ) {
    // Only the page itself loads here; a tapped web or mail link opens outside.
    if action.navigationType == .other, action.request.url?.absoluteString == "about:blank" {
      decisionHandler(.allow)
      return
    }
    decisionHandler(.cancel)
    guard action.navigationType == .linkActivated, let url = action.request.url,
      let scheme = url.scheme?.lowercased(), ["http", "https", "mailto"].contains(scheme)
    else { return }
    UIApplication.shared.open(url)
  }
}
