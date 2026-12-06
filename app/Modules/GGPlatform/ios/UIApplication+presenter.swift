internal import UIKit

extension UIApplication {
  /// The view controller on top of the active window, to present system UI from.
  var ggPresenter: UIViewController? {
    let scenes = connectedScenes.compactMap { $0 as? UIWindowScene }
    let window = scenes.flatMap(\.windows).first { $0.isKeyWindow } ?? scenes.first?.windows.first
    var top = window?.rootViewController
    while let presented = top?.presentedViewController { top = presented }
    return top
  }
}
