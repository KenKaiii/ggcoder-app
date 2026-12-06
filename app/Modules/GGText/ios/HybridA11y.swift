internal import NitroModules
internal import UIKit

final class HybridA11y: HybridA11ySpec {
  private static var observers: [Double: NSObjectProtocol] = [:]
  private static var nextId: Double = 1

  static func announce(message: String) throws {
    UIAccessibility.post(notification: .announcement, argument: message)
  }

  static func isReduceMotionEnabled() throws -> Bool {
    UIAccessibility.isReduceMotionEnabled
  }

  static func isVoiceOverRunning() throws -> Bool {
    UIAccessibility.isVoiceOverRunning
  }

  static func addReduceMotionListener(listener: any Callback<(Bool), Void>) throws -> Double {
    let id = nextId
    nextId += 1
    observers[id] = NotificationCenter.default.addObserver(
      forName: UIAccessibility.reduceMotionStatusDidChangeNotification, object: nil, queue: .main
    ) { _ in
      listener.callAndForget(UIAccessibility.isReduceMotionEnabled)
    }
    return id
  }

  static func removeListener(id: Double) throws {
    if let observer = observers.removeValue(forKey: id) {
      NotificationCenter.default.removeObserver(observer)
    }
  }
}
