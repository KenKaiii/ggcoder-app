import { describe, expect, test } from 'bun:test'
import { playFace, type PlaySkin } from './play-skin'

const captain = { body: 'round', ears: 'cat', eyes: 'normal', tint: 'sky' } as const
const coder = { body: 'wide', ears: 'none', eyes: 'normal', tint: 'sage' } as const
const skin = { tint: 'sky', agent: { name: 'Capitano', critter: captain }, faces: { 'my-site': coder }, channel: true } as unknown as PlaySkin

describe('playFace', () => {
  test('finds the captain and coders by name, ignoring case and spacing', () => {
    expect(playFace(skin, 'capitano')).toEqual({ name: 'Capitano', critter: captain })
    expect(playFace(skin, 'MySite')).toEqual({ name: 'my-site', critter: coder })
  })

  test('anyone not in the room has no face', () => {
    expect(playFace(skin, 'Pip')).toBeNull()
  })
})
