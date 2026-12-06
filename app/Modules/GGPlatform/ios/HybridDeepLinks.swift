internal import Foundation
internal import NitroModules

final class HybridDeepLinks: HybridDeepLinksSpec {
  private static var observers: [Double: NSObjectProtocol] = [:]
  private static var nextId: Double = 1

  static func takePending() throws -> String? {
    DeepLinkInbox.takePending()
  }

  static func addListener(listener: any Callback<(String), Void>) throws -> Double {
    let id = nextId
    nextId += 1
    observers[id] = NotificationCenter.default.addObserver(
      forName: DeepLinkInbox.notification, object: nil, queue: .main
    ) { note in
      guard let url = note.object as? String else { return }
      // Delivered live: drop the copy kept for a cold start.
      _ = DeepLinkInbox.takePending()
      listener.callAndForget(url)
    }
    return id
  }

  static func removeListener(id: Double) throws {
    if let observer = observers.removeValue(forKey: id) {
      NotificationCenter.default.removeObserver(observer)
    }
  }
}
