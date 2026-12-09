import Foundation
import NitroUIRuntime
import UIKit

final class SceneDelegate: NitroUISceneDelegate {
  // ggcoder:// links (the desktop's pairing link) go to GGPlatform's DeepLinks.
  // A launch link is also kept in UserDefaults: JavaScript may not be listening yet.
  private func deliver(_ url: URL) {
    guard url.scheme?.lowercased() == "ggcoder" else { return }
    UserDefaults.standard.set(url.absoluteString, forKey: "gg.pendingURL")
    // When it arrived: a link left unread (nothing was listening) goes stale instead of acting later.
    UserDefaults.standard.set(Date().timeIntervalSince1970, forKey: "gg.pendingURLAt")
    NotificationCenter.default.post(name: Notification.Name("GGOpenURL"), object: url.absoluteString)
  }

  override func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    super.scene(scene, willConnectTo: session, options: connectionOptions)
    if let url = connectionOptions.urlContexts.first?.url { deliver(url) }
  }

  @objc func scene(_ scene: UIScene, openURLContexts URLContexts: Set<UIOpenURLContext>) {
    for context in URLContexts { deliver(context.url) }
  }
}
