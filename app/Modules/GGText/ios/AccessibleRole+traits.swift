internal import UIKit

extension AccessibleRole {
  var traits: UIAccessibilityTraits {
    switch self {
    case .none: return []
    case .button: return .button
    case .link: return .link
    case .header: return .header
    case .image: return .image
    case .text: return .staticText
    case .tab: return .tabBar
    case .adjustable: return .adjustable
    case .summary: return .summaryElement
    }
  }
}
