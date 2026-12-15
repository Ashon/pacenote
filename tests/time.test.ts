import { describe, expect, it } from 'vitest'
import { inTime } from '../src/time.js'

describe('inTime', () => {
  it('gives what the work gives in time, else nothing once the time is up', async () => {
    expect(await inTime(Promise.resolve(3), 1_000)).toBe(3)
    const never = new Promise<number>(() => undefined)
    expect(await inTime(never, 10)).toBeUndefined()
    await expect(
      inTime(Promise.reject(new Error('no')), 1_000)
    ).rejects.toThrow('no')
  })
})
