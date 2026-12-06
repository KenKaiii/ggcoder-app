internal import AVFoundation
internal import NitroModules
internal import UIKit

final class HybridScanner: HybridScannerSpec {
  static func scanQR(prompt: String) throws -> any Promise<String?> {
    let promise = Promise_swift__Optional_swift__String_.pending()
    let present = {
      guard let presenter = UIApplication.shared.ggPresenter else {
        promise.reject(error: RuntimeError("There's no window to show the camera in."))
        return
      }
      let scanner = QRScannerViewController(prompt: prompt) { promise.resolve(result: $0) }
      guard scanner.configure() else {
        promise.reject(error: RuntimeError("This device has no camera that can scan."))
        return
      }
      presenter.present(scanner, animated: true)
    }
    switch AVCaptureDevice.authorizationStatus(for: .video) {
    case .authorized:
      DispatchQueue.main.async(execute: present)
    case .notDetermined:
      AVCaptureDevice.requestAccess(for: .video) { granted in
        DispatchQueue.main.async {
          if granted {
            present()
          } else {
            promise.reject(error: RuntimeError("Camera access was declined."))
          }
        }
      }
    default:
      promise.reject(error: RuntimeError("Camera access is off. Turn it on in Settings › GG Coder."))
    }
    return promise
  }
}
