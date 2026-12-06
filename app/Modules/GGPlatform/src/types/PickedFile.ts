/** A photo or file the user picked, ready to send as a prompt attachment. */
export interface PickedFile {
  /** `image`, `video` or `file`. */
  kind: string
  name: string
  mediaType: string
  /** The bytes as base64, no `data:` prefix. */
  data: string
}
