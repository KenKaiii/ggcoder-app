import Foundation
import UserNotifications

/// Push notifications reach JavaScript through GGPlatform's Notifications module
/// (Modules/GGPlatform/ios/PushInbox.swift): the device token and taps are kept
/// in UserDefaults for a cold start and posted for a running app.
final class PushDelegate: NSObject, UNUserNotificationCenterDelegate {
  static let shared = PushDelegate()

  /// Before launch finishes, so a tap that launched the app isn't missed.
  func install() {
    UNUserNotificationCenter.current().delegate = self
  }

  static func didRegister(_ deviceToken: Data) {
    let hex = deviceToken.map { String(format: "%02x", $0) }.joined()
    UserDefaults.standard.set(hex, forKey: "gg.apnsToken")
    NotificationCenter.default.post(name: Notification.Name("GGPushToken"), object: hex)
  }

  static func didFail(_ error: Error) {
    print("[push] registration failed: \(error.localizedDescription)")
  }

  // In the app the banner stays hidden: the app plays its own sound for what it shows.
  // C++ interop (this target) imports the handler's UNNotificationPresentationOptions as Int; 0 is "none".
  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping @Sendable (Int) -> Void
  ) {
    completionHandler(0)
  }

  @concurrent nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse
  ) async {
    let info = response.notification.request.content.userInfo
    var tap: [String: String] = [:]
    // `gg`: what the extension opened; `sealed`: the original, for when it couldn't.
    if let gg = info["gg"] as? String { tap["gg"] = gg }
    if let sealed = info["sealed"] as? String { tap["sealed"] = sealed }
    guard !tap.isEmpty, let data = try? JSONSerialization.data(withJSONObject: tap),
      let text = String(data: data, encoding: .utf8)
    else { return }
    await MainActor.run {
      UserDefaults.standard.set(text, forKey: "gg.pendingPushTap")
      UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "gg.pendingPushTapAt")
      NotificationCenter.default.post(name: Notification.Name("GGPushTap"), object: text)
    }
  }
}
