internal import Foundation

/// Links handed over by the app's scene delegate (ios/NitroUI/SceneDelegate.swift).
/// The delegate posts `GGOpenURL` and also leaves a launch link in UserDefaults,
/// because the module may not be loaded yet when the app opens from a link.
enum DeepLinkInbox {
  static let notification = Notification.Name("GGOpenURL")
  static let pendingKey = "gg.pendingURL"

  static func takePending() -> String? {
    let defaults = UserDefaults.standard
    guard let url = defaults.string(forKey: pendingKey) else { return nil }
    defaults.removeObject(forKey: pendingKey)
    return url
  }
}
