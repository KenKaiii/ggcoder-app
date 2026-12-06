internal import NitroModules
internal import UIKit

final class HybridPicker: HybridPickerSpec {
  private static func run(
    _ start: @escaping (UIViewController, @escaping (Result<[PickedFile], Error>) -> Void) -> Void
  ) -> any Promise<[PickedFile]> {
    let promise = Promise___GGPlatform__SwiftContainer_swift__Array___GGPlatform__PickedFile_.pending()
    DispatchQueue.main.async {
      guard let presenter = UIApplication.shared.ggPresenter else {
        promise.reject(error: RuntimeError("There's no window to show the picker in."))
        return
      }
      start(presenter) { result in
        switch result {
        case .success(let files): promise.resolve(result: files)
        case .failure(let error): promise.reject(error: error)
        }
      }
    }
    return promise
  }

  static func pickPhotos(limit: Double) throws -> any Promise<[PickedFile]> {
    run { presenter, done in
      PhotoPickerSession(onFinish: done).present(limit: Int(limit), from: presenter)
    }
  }

  static func pickFiles(limit: Double, maxBytes: Double) throws -> any Promise<[PickedFile]> {
    run { presenter, done in
      FilePickerSession(maxBytes: Int(maxBytes), onFinish: done).present(limit: Int(limit), from: presenter)
    }
  }
}
