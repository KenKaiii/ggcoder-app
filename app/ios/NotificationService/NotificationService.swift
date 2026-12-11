import CryptoKit
import Foundation
import Security
import UserNotifications

/// Opens a GG push. The relay and Apple only carry `sealed`: ChaCha20-Poly1305
/// under the push key the app keeps in the shared Keychain group, AAD "gg-push/1",
/// base64url(nonce || ciphertext || tag) (ggcoder phone-bridge/push.ts). If it can't
/// be opened (say, the phone hasn't been unlocked since it started), the generic text stays.
final class NotificationService: UNNotificationServiceExtension {
  private var deliver: ((UNNotificationContent) -> Void)?
  private var fallback: UNNotificationContent?

  override func didReceive(
    _ request: UNNotificationRequest,
    withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
  ) {
    deliver = contentHandler
    fallback = request.content
    guard
      let content = request.content.mutableCopy() as? UNMutableNotificationContent,
      let sealed = request.content.userInfo["sealed"] as? String,
      let plain = Self.open(sealed),
      let payload = try? JSONSerialization.jsonObject(with: plain) as? [String: Any],
      payload["v"] as? Int == 1,
      let title = payload["t"] as? String,
      let body = payload["b"] as? String
    else {
      contentHandler(request.content)
      return
    }
    content.title = title
    content.body = body
    // The tap handler reads the opened payload rather than opening it again.
    content.userInfo["gg"] = String(data: plain, encoding: .utf8)
    contentHandler(content)
  }

  override func serviceExtensionTimeWillExpire() {
    if let deliver, let fallback { deliver(fallback) }
  }

  static func open(_ sealed: String) -> Data? {
    guard let keyText = pushKey(), let key = b64url(keyText), key.count == 32, let raw = b64url(sealed),
      raw.count >= 28, let box = try? ChaChaPoly.SealedBox(combined: raw)
    else { return nil }
    return try? ChaChaPoly.open(box, using: SymmetricKey(data: key), authenticating: Data("gg-push/1".utf8))
  }

  static func b64url(_ s: String) -> Data? {
    var t = s.replacingOccurrences(of: "-", with: "+").replacingOccurrences(of: "_", with: "/")
    while t.count % 4 != 0 { t += "=" }
    return Data(base64Encoded: t)
  }

  /// The same item the app writes (GGPlatform PushInbox.swift PushKeyStore).
  static func pushKey() -> String? {
    var q: [String: Any] = [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: "com.ggcoder.mobile.push",
      kSecAttrAccount as String: "pushKey",
      kSecReturnData as String: true,
      kSecMatchLimit as String: kSecMatchLimitOne,
    ]
    if let group = Bundle.main.object(forInfoDictionaryKey: "GGKeychainGroup") as? String { q[kSecAttrAccessGroup as String] = group }
    var item: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &item) == errSecSuccess, let data = item as? Data else { return nil }
    return String(data: data, encoding: .utf8)
  }
}
