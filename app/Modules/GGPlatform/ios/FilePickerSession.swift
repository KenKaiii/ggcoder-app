internal import NitroModules
internal import UIKit
internal import UniformTypeIdentifiers

/// One run of the system document picker; reports files as attachments once.
final class FilePickerSession: NSObject, UIDocumentPickerDelegate {
  private let maxBytes: Int
  private let onFinish: (Result<[PickedFile], Error>) -> Void
  private var keepAlive: FilePickerSession?

  init(maxBytes: Int, onFinish: @escaping (Result<[PickedFile], Error>) -> Void) {
    self.maxBytes = maxBytes
    self.onFinish = onFinish
    super.init()
    keepAlive = self
  }

  func present(limit: Int, from presenter: UIViewController) {
    let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)
    picker.allowsMultipleSelection = limit > 1
    picker.delegate = self
    presenter.present(picker, animated: true)
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    onFinish(.success([]))
    keepAlive = nil
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    defer { keepAlive = nil }
    do {
      let files = try urls.map { url -> PickedFile in
        let size = (try? url.resourceValues(forKeys: [.fileSizeKey]).fileSize) ?? 0
        if size > maxBytes {
          throw RuntimeError("\(url.lastPathComponent) is over \(maxBytes / 1_000_000) MB.")
        }
        let data = try Data(contentsOf: url)
        let type = UTType(filenameExtension: url.pathExtension)
        let mime = type?.preferredMIMEType ?? "application/octet-stream"
        let kind = type?.conforms(to: .image) == true ? "image" : type?.conforms(to: .movie) == true ? "video" : "file"
        return PickedFile(kind: kind, name: url.lastPathComponent, mediaType: mime, data: data.base64EncodedString())
      }
      onFinish(.success(files))
    } catch {
      onFinish(.failure(error))
    }
  }
}
