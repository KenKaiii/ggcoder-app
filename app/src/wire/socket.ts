// The relay socket on the phone: nitro-networking's WebSocket, with sends
// kept in order (each sealed message carries a counter the computer checks).
import { WebSocket } from 'nitro-networking'
import type { SocketFactory } from './link'

export const nativeSocket: SocketFactory = (url, on) => {
  const ws = new WebSocket(url)
  let queue: Promise<void> = Promise.resolve()
  let closed = false
  const close = () => {
    if (closed) return
    closed = true
    on.closed()
  }
  ws.addOnOpenedListener(() => on.open())
  ws.addOnMessageReceivedListener((data) => {
    if (typeof data === 'string') on.message(data)
  })
  ws.addOnErrorListener(() => close())
  ws.addOnClosedListener(() => close())
  return {
    send(text) {
      queue = queue.then(() => ws.send(text)).catch(() => {
        ws.close()
        close()
      })
    },
    close() {
      closed = true
      ws.close()
    },
  }
}
