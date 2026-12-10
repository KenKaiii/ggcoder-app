// Every question is answered in one place: the question card above the message box, in the thread that asked.
import { seedAsk } from '../store/ask-flow'
import { useApp, useStore } from '../store/context'
import type { PlayRequest } from '../wire/protocol'

/** Opens the thread that asked `request`, its question card open and ready to answer. */
export function useOpenRequest(): (request: PlayRequest) => void {
  const store = useStore()
  const play = useApp((s) => s.play)
  return (request) => {
    const channel = play?.channels.find((c) => c.id === request.channelId)
    if (!channel) return
    seedAsk(request.askId, {}, 0, false, true)
    if (request.project && request.sessionPath) void store.openCoder(channel, { project: request.project, sessionPath: request.sessionPath })
    else void store.openCaptain(channel)
  }
}
