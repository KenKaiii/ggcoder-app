internal import AVFoundation
internal import AVKit
internal import Foundation
internal import NitroModules
internal import UIKit

final class HybridPlayer: HybridPlayerSpec {
  private static var folder: URL {
    FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
      .appendingPathComponent("recordings", isDirectory: true)
  }

  /// A file in the recordings folder; names are plain file names, never paths.
  private static func file(_ name: String) throws -> URL {
    guard !name.isEmpty, name.count <= 200, !name.hasPrefix("."), !name.contains("/") else {
      throw RuntimeError("That isn't a recording name.")
    }
    return folder.appendingPathComponent(name, isDirectory: false)
  }

  static func has(name: String, size: Double) throws -> Bool {
    let attributes = try? FileManager.default.attributesOfItem(atPath: try file(name).path)
    return (attributes?[.size] as? NSNumber)?.int64Value == Int64(size)
  }

  static func write(name: String, base64: String, append: Bool) throws {
    let url = try file(name)
    guard let data = Data(base64Encoded: base64) else {
      throw RuntimeError("The recording arrived damaged.")
    }
    try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    if append, FileManager.default.fileExists(atPath: url.path) {
      let handle = try FileHandle(forWritingTo: url)
      defer { try? handle.close() }
      _ = try handle.seekToEnd()
      try handle.write(contentsOf: data)
    } else {
      try data.write(to: url, options: .atomic)
    }
  }

  static func remove(name: String) throws {
    let url = try file(name)
    if FileManager.default.fileExists(atPath: url.path) {
      try FileManager.default.removeItem(at: url)
    }
  }

  static func play(name: String, title: String) throws -> any Promise<Void> {
    let url = try file(name)
    guard FileManager.default.fileExists(atPath: url.path) else {
      throw RuntimeError("The recording isn't on this phone yet.")
    }
    let promise = Promise_void.pending()
    DispatchQueue.main.async {
      guard let presenter = UIApplication.shared.ggPresenter else {
        promise.reject(error: RuntimeError("There's no window to show the recording in."))
        return
      }
      // Sound plays even with the ring switch on silent, like other video apps.
      try? AVAudioSession.sharedInstance().setCategory(.playback, mode: .moviePlayback)
      let item = AVPlayerItem(url: url)
      let label = AVMutableMetadataItem()
      label.identifier = .commonIdentifierTitle
      label.value = title as NSString
      label.extendedLanguageTag = "und"
      item.externalMetadata = [label]
      let player = AVPlayer(playerItem: item)
      let screen = RecordingPlayerViewController { promise.resolve() }
      screen.player = player
      screen.modalPresentationStyle = .fullScreen
      presenter.present(screen, animated: true) { player.play() }
    }
    return promise
  }

  static func clear() throws {
    if FileManager.default.fileExists(atPath: folder.path) {
      try FileManager.default.removeItem(at: folder)
    }
  }
}

/// The system player, reporting once when it's closed.
private final class RecordingPlayerViewController: AVPlayerViewController {
  private var onClose: (() -> Void)?

  init(onClose: @escaping () -> Void) {
    self.onClose = onClose
    super.init(nibName: nil, bundle: nil)
  }

  @available(*, unavailable)
  required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }

  override func viewDidDisappear(_ animated: Bool) {
    super.viewDidDisappear(animated)
    guard isBeingDismissed || presentingViewController == nil else { return }
    player?.pause()
    onClose?()
    onClose = nil
  }
}
