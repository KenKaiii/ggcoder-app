internal import Foundation

/// Links handed over by the app's scene delegate (ios/NitroUI/SceneDelegate.swift).
/// The delegate posts `GGOpenURL` and also leaves a launch link in UserDefaults,
/// because the module may not be loaded yet when the app opens from a link.
enum DeepLinkInbox {
  static let notification = Notification.Name("GGOpenURL")
  static let pendingKey = "gg.pendingURL"
  static let pendingAtKey = "gg.pendingURLAt"
  /// A link is acted on when it's opened; one nothing read within this long is dropped, so an old
  /// pairing link can't surface as "expired" on some later launch.
  static let freshFor: TimeInterval = 120

  static func takePending() -> String? {
    let defaults = UserDefaults.standard
    let url = defaults.string(forKey: pendingKey)
    let at = defaults.double(forKey: pendingAtKey)
    defaults.removeObject(forKey: pendingKey)
    defaults.removeObject(forKey: pendingAtKey)
    guard let url else { return nil }
    // A link left by a build that didn't stamp it (at == 0) counts as stale too.
    guard at > 0, Date().timeIntervalSince1970 - at < freshFor else { return nil }
    return url
  }
}
