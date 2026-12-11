internal import Foundation
internal import Security

/// What the app delegate (ios/NitroUI/PushDelegate.swift) hands over: the APNs
/// device token and tapped notifications. Kept in UserDefaults for a cold start
/// (JavaScript may not be listening yet) and posted for a running app.
enum PushInbox {
  static let tokenNote = Notification.Name("GGPushToken")
  static let tapNote = Notification.Name("GGPushTap")
  static let tokenKey = "gg.apnsToken"
  static let tapKey = "gg.pendingPushTap"
  static let tapAtKey = "gg.pendingPushTapAt"
  /// A tap nobody read within this long is dropped rather than opening a thread on some later launch.
  static let freshFor: TimeInterval = 120

  static func takePendingTap() -> String? {
    let defaults = UserDefaults.standard
    let tap = defaults.string(forKey: tapKey)
    let at = defaults.double(forKey: tapAtKey)
    defaults.removeObject(forKey: tapKey)
    defaults.removeObject(forKey: tapAtKey)
    guard let tap, at > 0, Date().timeIntervalSince1970 - at < freshFor else { return nil }
    return tap
  }
}

/// The push key, in the Keychain group shared with the notification extension
/// (`GGKeychainGroup` in Info.plist). Readable after the first unlock, so a push
/// arriving on a locked phone can still be opened; never synced or backed up.
enum PushKeyStore {
  static let service = "com.ggcoder.mobile.push"
  static let account = "pushKey"

  private static var query: [String: Any] {
    var q: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: account,
    ]
    if let group = Bundle.main.object(forInfoDictionaryKey: "GGKeychainGroup") as? String, !group.contains("$(") {
      q[kSecAttrAccessGroup as String] = group
    }
    return q
  }

  static func get() -> String? {
    var q = query
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var item: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
    return String(data: data, encoding: .utf8)
  }

  static func set(_ value: String) -> OSStatus {
    let update: [String: Any] = [
      kSecValueData as String: Data(value.utf8),
      kSecAttrAccessible as String: kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly,
    ]
    var status = SecItemUpdate(query as CFDictionary, update as CFDictionary)
    if status == errSecItemNotFound {
      var add = query
      add.merge(update) { _, new in new }
      status = SecItemAdd(add as CFDictionary, nil)
    }
    return status
  }

  static func clear() {
    SecItemDelete(query as CFDictionary)
  }
}
