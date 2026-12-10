import { describe, expect, test } from 'bun:test'
import { ORBIT_MS, orbitAt, RING, welcomeCast } from './welcome-cast'

describe('the onboarding cast', () => {
  for (const seed of [1, 42, 1796832000000, 987654321]) {
    const cast = welcomeCast(seed)
    test(`seed ${seed}: nine critters, no two alike`, () => {
      expect(cast).toHaveLength(9)
      expect(new Set(cast.map((m) => m.critter.tint)).size).toBe(9)
      expect(new Set(cast.map((m) => `${m.critter.body}/${m.critter.ears}`)).size).toBe(9)
      expect(new Set(cast.map((m) => m.id)).size).toBe(9)
      expect(cast.some((m) => m.critter.tint === 'grey')).toBe(false)
    })
    test(`seed ${seed}: they are spread round the ring, each with a sway of its own`, () => {
      const turns = cast.map((m) => (((m.angle / (2 * Math.PI)) % 1) + 1) % 1).sort((p, q) => p - q)
      for (let i = 0; i < turns.length; i++) {
        const gap = i === 0 ? turns[0]! + 1 - turns[turns.length - 1]! : turns[i]! - turns[i - 1]!
        expect(gap).toBeGreaterThan(0.08)
        expect(gap).toBeLessThan(0.14)
      }
      for (const m of cast) {
        expect(m.size).toBeGreaterThanOrEqual(60)
        expect(m.size).toBeLessThanOrEqual(92)
        expect(m.orbit).toBeGreaterThanOrEqual(0.86)
        expect(m.orbit).toBeLessThanOrEqual(1)
      }
      expect(new Set(cast.map((m) => m.swayMs)).size).toBeGreaterThan(5)
    })
    test(`seed ${seed}: every one swirls clockwise, all the way round, clear of the words`, () => {
      for (const m of cast) {
        let swept = 0
        for (let ms = 0; ms < ORBIT_MS; ms += 600) {
          const [a, b] = [orbitAt(m, ms), orbitAt(m, ms + 600)]
          // On a screen (y down) a clockwise step turns the arm from the centre to the right: a positive cross product.
          const cross = (a.x - RING.cx) * (b.y - RING.cy) - (a.y - RING.cy) * (b.x - RING.cx)
          expect(cross).toBeGreaterThan(0)
          // Never a critter that barely moves: each step is a visible stride.
          expect(Math.hypot((b.x - a.x) * 390, (b.y - a.y) * 680)).toBeGreaterThan(12)
          expect(Math.abs(b.turn)).toBeLessThanOrEqual(m.tilt)
          expect(Math.hypot((a.x - RING.cx) / RING.rx, (a.y - RING.cy) / RING.ry)).toBeGreaterThan(0.85)
          expect(a.y).toBeGreaterThan(0.18)
          expect(a.y).toBeLessThan(0.88)
          swept += Math.asin(Math.min(1, cross / (Math.hypot(a.x - RING.cx, a.y - RING.cy) * Math.hypot(b.x - RING.cx, b.y - RING.cy))))
        }
        const back = orbitAt(m, ORBIT_MS)
        expect(back.x).toBeCloseTo(orbitAt(m, 0).x, 6)
        expect(back.y).toBeCloseTo(orbitAt(m, 0).y, 6)
        expect(swept).toBeGreaterThan(6)
      }
    })
  }
  test('the same seed casts the same critters, another seed a different lot', () => {
    expect(welcomeCast(7)).toEqual(welcomeCast(7))
    expect(welcomeCast(7)).not.toEqual(welcomeCast(8))
  })
})
