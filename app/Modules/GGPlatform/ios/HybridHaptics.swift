internal import NitroModules
internal import UIKit

final class HybridHaptics: HybridHapticsSpec {
  static func play(kind: HapticKind) throws {
    switch kind {
    case .light: UIImpactFeedbackGenerator(style: .light).impactOccurred()
    case .medium: UIImpactFeedbackGenerator(style: .medium).impactOccurred()
    case .heavy: UIImpactFeedbackGenerator(style: .heavy).impactOccurred()
    case .selection: UISelectionFeedbackGenerator().selectionChanged()
    case .success: UINotificationFeedbackGenerator().notificationOccurred(.success)
    case .warning: UINotificationFeedbackGenerator().notificationOccurred(.warning)
    case .error: UINotificationFeedbackGenerator().notificationOccurred(.error)
    }
  }
}
