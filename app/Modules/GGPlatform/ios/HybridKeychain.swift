internal import Foundation
internal import NitroModules
internal import Security

final class HybridKeychain: HybridKeychainSpec {
  private static let service = "com.ggcoder.mobile"

  private static func query(_ key: String) -> [String: Any] {
    [
      kSecClass as String: kSecClassGenericPassword,
      kSecAttrService as String: service,
      kSecAttrAccount as String: key,
    ]
  }

  static func get(key: String) throws -> String? {
    var q = query(key)
    q[kSecReturnData as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var item: CFTypeRef?
    let status = SecItemCopyMatching(q as CFDictionary, &item)
    if status == errSecItemNotFound { return nil }
    guard status == errSecSuccess, let data = item as? Data else {
      throw RuntimeError("Keychain read failed (\(status))")
    }
    return String(data: data, encoding: .utf8)
  }

  static func set(key: String, value: String) throws {
    let data = Data(value.utf8)
    let update: [String: Any] = [
      kSecValueData as String: data,
      // Only while unlocked, and never synced or restored to another device.
      kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly,
    ]
    var status = SecItemUpdate(query(key) as CFDictionary, update as CFDictionary)
    if status == errSecItemNotFound {
      var add = query(key)
      add.merge(update) { _, new in new }
      status = SecItemAdd(add as CFDictionary, nil)
    }
    guard status == errSecSuccess else { throw RuntimeError("Keychain write failed (\(status))") }
  }

  static func remove(key: String) throws -> Bool {
    let status = SecItemDelete(query(key) as CFDictionary)
    if status == errSecItemNotFound { return false }
    guard status == errSecSuccess else { throw RuntimeError("Keychain delete failed (\(status))") }
    return true
  }
}
