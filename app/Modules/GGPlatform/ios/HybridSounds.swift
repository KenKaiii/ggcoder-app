internal import AudioToolbox
internal import Foundation
internal import NitroModules

final class HybridSounds: HybridSoundsSpec {
  private static var ids: [String: SystemSoundID] = [:]

  /// Loaded once from the app bundle (ios/NitroUI/Sounds), the same files pushes play.
  private static func id(_ name: String) -> SystemSoundID? {
    if let cached = ids[name] { return cached }
    guard let url = Bundle.main.url(forResource: name, withExtension: "caf") else { return nil }
    var sound: SystemSoundID = 0
    guard AudioServicesCreateSystemSoundID(url as CFURL, &sound) == kAudioServicesNoError else { return nil }
    ids[name] = sound
    return sound
  }

  static func play(kind: SoundKind) throws {
    let name = kind == .done ? "gg-done" : "gg-ask"
    guard let sound = id(name) else { return }
    AudioServicesPlaySystemSound(sound)
  }
}
