internal import UIKit

/// A read-only, self-sizing UITextView: selection and links, no scrolling or editing.
final class RichTextView: UITextView, UITextViewDelegate {
  var onLink: ((String) -> Void)?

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
