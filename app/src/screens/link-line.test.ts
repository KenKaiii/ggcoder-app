import { expect, test } from 'bun:test'
import { linkNote } from './link-line'

test('the pill says Connecting until the link has been up once, then Reconnecting', () => {
  expect(linkNote({ link: 'connecting', linkedOnce: false })).toEqual({ kind: 'connecting', text: 'Connecting…', mood: 'working' })
  expect(linkNote({ link: 'connecting', linkedOnce: true })).toEqual({ kind: 'reconnecting', text: 'Reconnecting…', mood: 'working' })
})

test('each waiting state has its own short line and critter mood', () => {
  expect(linkNote({ link: 'offline', linkedOnce: true })).toEqual({ kind: 'offline', text: 'No connection', mood: 'failed' })
  expect(linkNote({ link: 'computer-offline', linkedOnce: true })).toEqual({ kind: 'computer-offline', text: 'Computer offline', mood: 'asleep' })
  expect(linkNote({ link: 'online', linkedOnce: true })).toEqual({ kind: 'connected', text: 'Connected', mood: 'done' })
})

test('pairing states have no pill: the pairing screen says it', () => {
  expect(linkNote({ link: 'unpaired', linkedOnce: false })).toBeNull()
  expect(linkNote({ link: 'refused', linkedOnce: false })).toBeNull()
})
