internal import NitroModules
internal import UIKit

final class HybridClipboard: HybridClipboardSpec {
  static func getString() throws -> String? {
    UIPasteboard.general.string
  }

  static func setString(text: String) throws {
    UIPasteboard.general.string = text
  }
}
