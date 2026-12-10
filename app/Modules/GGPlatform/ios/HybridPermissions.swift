internal import AVFoundation
internal import NitroModules
internal import UIKit

final class HybridPermissions: HybridPermissionsSpec {
  private static var observers: [Double: NSObjectProtocol] = [:]
  private static var nextId: Double = 1

  private static var cameraState: PermissionState {
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized: return .granted
    case .notDetermined: return .undetermined
    case .restricted: return .restricted
    default: return .denied
    }
  }

  static func camera() throws -> PermissionState {
    cameraState
  }

  static func requestCamera() throws -> any Promise<PermissionState> {
    let promise = Promise___GGPlatform__PermissionState.pending()
    // The system shows its prompt once; after that the answer only changes in Settings.
    guard cameraState == .undetermined else {
      promise.resolve(result: cameraState)
      return promise
    }
    AVCaptureDevice.requestAccess(for: .video) { _ in
      DispatchQueue.main.async { promise.resolve(result: cameraState) }
    }
    return promise
  }

  static func addActiveListener(listener: any Callback<(), Void>) throws -> Double {
    let id = nextId
    nextId += 1
    observers[id] = NotificationCenter.default.addObserver(
      forName: UIApplication.didBecomeActiveNotification, object: nil, queue: .main
    ) { _ in
      listener.callAndForget(())
    }
    return id
  }

  static func removeActiveListener(id: Double) throws {
    if let observer = observers.removeValue(forKey: id) {
      NotificationCenter.default.removeObserver(observer)
    }
  }
}
