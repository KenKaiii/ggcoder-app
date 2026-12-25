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

  // The completion-handler form, finished on main: the async form's thunk trapped on a cold launch from a tap.
  nonisolated func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping @Sendable () -> Void
  ) {
    let info = response.notification.request.content.userInfo
    var tap: [String: String] = [:]
    // `gg`: what the extension opened; `sealed`: the original, for when it couldn't.
    if let gg = info["gg"] as? String { tap["gg"] = gg }
    if let sealed = info["sealed"] as? String { tap["sealed"] = sealed }
    let text = tap.isEmpty
      ? nil
      : (try? JSONSerialization.data(withJSONObject: tap)).flatMap { String(data: $0, encoding: .utf8) }
    DispatchQueue.main.async {
      if let text {
        UserDefaults.standard.set(text, forKey: "gg.pendingPushTap")
        UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "gg.pendingPushTapAt")
        NotificationCenter.default.post(name: Notification.Name("GGPushTap"), object: text)
      }
      completionHandler()
    }
  }
}
