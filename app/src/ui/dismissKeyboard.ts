import { Keyboard, TapGestureRecognizer } from 'nitro-ui-renderer'

/** A tap on empty space hides the keyboard. A tap recognizer fails on a drag, so scrolls over the content still work. */
export function tapToDismissKeyboard() {
  const tap = new TapGestureRecognizer()
  tap.onTap = () => void Keyboard.dismiss()
  return [tap]
}
