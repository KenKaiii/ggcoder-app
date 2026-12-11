internal import Foundation
internal import NitroModules
internal import UIKit
internal import UserNotifications

final class HybridNotifications: HybridNotificationsSpec {
  private static var observers: [Double: NSObjectProtocol] = [:]
  private static var nextId: Double = 1

  private static func state(_ s: UNAuthorizationStatus) -> PermissionState {
    switch s {
    case .authorized, .provisional, .ephemeral: return .granted
    case .notDetermined: return .undetermined
    default: return .denied
    }
  }

  private static func current(_ done: @escaping (PermissionState) -> Void) {
    UNUserNotificationCenter.current().getNotificationSettings { settings in
      DispatchQueue.main.async { done(state(settings.authorizationStatus)) }
    }
  }

  static func status() throws -> any Promise<PermissionState> {
    let promise = Promise___GGPlatform__PermissionState.pending()
    current { promise.resolve(result: $0) }
    return promise
  }

  static func request() throws -> any Promise<PermissionState> {
    let promise = Promise___GGPlatform__PermissionState.pending()
    UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound, .badge]) { _, _ in
      current { promise.resolve(result: $0) }
    }
    return promise
  }

  static func registerForPush() throws {
    DispatchQueue.main.async { UIApplication.shared.registerForRemoteNotifications() }
  }

  static func unregisterForPush() throws {
    DispatchQueue.main.async { UIApplication.shared.unregisterForRemoteNotifications() }
    UserDefaults.standard.removeObject(forKey: PushInbox.tokenKey)
  }

  /// Development-signed builds carry a provisioning profile saying so; App Store and TestFlight builds carry none.
  static func environment() throws -> PushEnv {
    #if targetEnvironment(simulator)
      return .sandbox
    #else
      guard
        let url = Bundle.main.url(forResource: "embedded", withExtension: "mobileprovision"),
        let data = try? Data(contentsOf: url),
        let text = String(data: data, encoding: .isoLatin1)
      else { return .production }
      let compact = text.replacingOccurrences(of: "[\\s]", with: "", options: .regularExpression)
      return compact.contains("<key>aps-environment</key><string>development</string>") ? .sandbox : .production
    #endif
  }

  static func token() throws -> String? {
    UserDefaults.standard.string(forKey: PushInbox.tokenKey)
  }

  private static func observe(_ name: Notification.Name, _ deliver: @escaping (String) -> Void) -> Double {
    let id = nextId
    nextId += 1
    observers[id] = NotificationCenter.default.addObserver(forName: name, object: nil, queue: .main) { note in
      guard let text = note.object as? String else { return }
      deliver(text)
    }
    return id
  }

  private static func remove(_ id: Double) {
    if let observer = observers.removeValue(forKey: id) {
      NotificationCenter.default.removeObserver(observer)
    }
  }

  static func addTokenListener(listener: any Callback<(String), Void>) throws -> Double {
    observe(PushInbox.tokenNote) { listener.callAndForget($0) }
  }

  static func removeTokenListener(id: Double) throws {
    remove(id)
  }

  static func takePendingTap() throws -> String? {
    PushInbox.takePendingTap()
  }

  static func addTapListener(listener: any Callback<(String), Void>) throws -> Double {
    observe(PushInbox.tapNote) { tap in
      // Delivered live: drop the copy kept for a cold start.
      _ = PushInbox.takePendingTap()
      listener.callAndForget(tap)
    }
  }

  static func removeTapListener(id: Double) throws {
    remove(id)
  }

  static func pushKey() throws -> String? {
    PushKeyStore.get()
  }

  static func setPushKey(key: String) throws {
    let status = PushKeyStore.set(key)
    guard status == errSecSuccess else { throw RuntimeError("Keychain write failed (\(status))") }
  }

  static func clearPushKey() throws {
    PushKeyStore.clear()
  }
}
