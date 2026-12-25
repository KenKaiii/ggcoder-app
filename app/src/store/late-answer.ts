// A question answered after its agent moved on reaches the agent as a user
// message (gg-engine ask-user.ts formatLateAnswer). The chat shows it as your
// answer, under the question it answers, not as the framed text.
import type { AskAnswers } from './types'

const NOTE = '(You asked this earlier and continued on an assumption. If this answer differs, adjust the affected work; if it matches, carry on.)'

/** The message the computer sends the agent (formatLateAnswer), so the phone's own copy matches the transcript's. */
export function lateAnswerText(questions: readonly { id: string; question: string }[], answers: AskAnswers): string {
  const body = questions
    .map((q) => {
      const answer = answers[q.id]
      const text = Array.isArray(answer) ? answer.join(', ') : answer
      return `Late answer to: ${q.question}\n→ ${text?.trim() ? text.trim() : '(no answer)'}`
    })
    .join('\n\n')
  return `${body}\n\n${NOTE}`
}

/** The questions and answers a late-answer message holds; null for any other message. */
export function parseLateAnswer(text: string): { question: string; answer: string }[] | null {
  if (!text.startsWith('Late answer to: ')) return null
  const parts: { question: string; answer: string }[] = []
  const re = /Late answer to: ([\s\S]*?)\n→ ([\s\S]*?)(?=\n\nLate answer to: |\n\n\(You asked this earlier|$)/g
  for (const m of text.matchAll(re)) {
    const question = m[1]!.trim()
    let answer = m[2]!.trim()
    // Saved Play approvals have only the gate's value, not its option labels.
    if (/^Allow the .+ coder: .+\?$/.test(question)) {
      if (answer === 'job') answer = 'This job'
      else if (answer === 'once') answer = 'Allow once'
      else if (answer === 'reject') answer = 'Reject'
    }
    parts.push({ question, answer })
  }
  return parts.length > 0 ? parts : null
}
