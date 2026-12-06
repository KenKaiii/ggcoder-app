internal import Foundation
internal import NitroModules
internal import Security

final class HybridSecureRandom: HybridSecureRandomSpec {
  static func bytes(count: Double) throws -> ArrayBuffer {
    guard count >= 0, count <= 65536, count == count.rounded() else {
      throw RuntimeError("SecureRandom.bytes: count must be a whole number from 0 to 65536")
    }
    var data = Data(count: Int(count))
    let status = data.withUnsafeMutableBytes { buffer -> OSStatus in
      guard let base = buffer.baseAddress, buffer.count > 0 else { return errSecSuccess }
      return SecRandomCopyBytes(kSecRandomDefault, buffer.count, base)
    }
    guard status == errSecSuccess else {
      throw RuntimeError("SecureRandom.bytes: the system generator failed (\(status))")
    }
    return try ArrayBuffer.copy(data: data)
  }
}
