import { describe, expect, it } from 'vitest'
import { aroundChanges, lineDiff } from './line-diff'

describe('lineDiff', () => {
  it('keeps shared lines and puts what went out before what came in', () => {
    const was = ['1. a', '2. b', '3. c', '4. d'].join('\n')
    const now = ['1. a', '2. b', '3. C', '4. d', '5. e'].join('\n')
    expect(lineDiff(was, now)).toEqual([
      { kind: 'same', text: '1. a', was: 1, now: 1 },
      { kind: 'same', text: '2. b', was: 2, now: 2 },
      { kind: 'out', text: '3. c', was: 3 },
      { kind: 'in', text: '3. C', now: 3 },
      { kind: 'same', text: '4. d', was: 4, now: 4 },
      { kind: 'in', text: '5. e', now: 5 },
    ])
  })

  it('reads CRLF and LF line ends as the same', () => {
    const was = ['1. a', '2. b', '3. c'].join('\r\n')
    const now = ['1. a', '2. B', '3. c'].join('\n')
    expect(lineDiff(was, now).filter((line) => line.kind !== 'same')).toEqual([
      { kind: 'out', text: '2. b', was: 2 },
      { kind: 'in', text: '2. B', now: 2 },
    ])
  })

  it('folds the lines far from any change', () => {
    const was = Array.from({ length: 10 }, (_, i) => `line ${i}`).join('\n')
    const now = was.replace('line 8', 'line eight')
    const shown = aroundChanges(lineDiff(was, now), 1)
    expect(shown[0]).toBeNull()
    expect(shown.filter(Boolean).map((line) => line!.text)).toEqual([
      'line 7',
      'line 8',
      'line eight',
      'line 9',
    ])
  })
})
