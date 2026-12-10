import { describe, expect, test } from 'bun:test'
import { isDockPage, pageOf } from './dock-route'

describe('the dock page', () => {
  test('is the top of the stack, past any sheet', () => {
    expect(pageOf({ index: 0, routes: [{ name: 'Home' }] })).toBe('Home')
    expect(pageOf({ index: 1, routes: [{ name: 'Home' }, { name: 'Chat' }] })).toBe('Chat')
    expect(pageOf({ index: 2, routes: [{ name: 'Home' }, { name: 'Chat' }, { name: 'More' }] })).toBe('Chat')
    expect(pageOf(undefined)).toBe('Home')
  })

  test('only the dock pages have it', () => {
    expect(isDockPage('Home')).toBe(true)
    expect(isDockPage('Channel')).toBe(true)
    expect(isDockPage('Chat')).toBe(false)
  })
})
