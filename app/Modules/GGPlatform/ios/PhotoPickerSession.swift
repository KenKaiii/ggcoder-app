internal import PhotosUI
internal import UIKit

/// One run of the system photo picker; reports JPEG attachments once.
final class PhotoPickerSession: NSObject, PHPickerViewControllerDelegate {
  private let onFinish: (Result<[PickedFile], Error>) -> Void
  private var keepAlive: PhotoPickerSession?

  init(onFinish: @escaping (Result<[PickedFile], Error>) -> Void) {
    self.onFinish = onFinish
    super.init()
    keepAlive = self
  }

  func present(limit: Int, from presenter: UIViewController) {
    var config = PHPickerConfiguration()
    config.filter = .images
    config.selectionLimit = max(1, limit)
    let picker = PHPickerViewController(configuration: config)
    picker.delegate = self
    presenter.present(picker, animated: true)
  }

  func picker(_ picker: PHPickerViewController, didFinishPicking results: [PHPickerResult]) {
    picker.dismiss(animated: true)
    let group = DispatchGroup()
    var files = [PickedFile?](repeating: nil, count: results.count)
    var failure: Error?
    for (i, result) in results.enumerated() {
      group.enter()
      result.itemProvider.loadObject(ofClass: UIImage.self) { object, error in
        defer { group.leave() }
        guard let image = object as? UIImage,
          let jpeg = image.ggJPEGAttachment(maxSide: 2048, quality: 0.85)
        else {
          failure = error ?? failure
          return
        }
        let base = result.itemProvider.suggestedName ?? "Photo \(i + 1)"
        files[i] = PickedFile(
          kind: "image", name: "\(base).jpg", mediaType: "image/jpeg", data: jpeg.base64EncodedString())
      }
    }
    group.notify(queue: .main) { [self] in
      let picked = files.compactMap { $0 }
      if picked.isEmpty, let failure {
        onFinish(.failure(failure))
      } else {
        onFinish(.success(picked))
      }
      keepAlive = nil
    }
  }
}
