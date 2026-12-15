import { describe, expect, it } from 'vitest'
import { codeLines, hasRunBlock } from './skill-code'

const SKILL = [
  '# Release notes',
  '## Run',
  '```bash',
  'git log --oneline "$FROM"..HEAD',
  '',
  'pnpm check',
  '```',
  '## Checks',
  '- `pnpm check` exits 0',
].join('\r\n')

describe('codeLines', () => {
  it('marks the fences and the lines between them, blank ones too', () => {
    expect([...codeLines(SKILL)]).toEqual([
      [3, 'fence'],
      [4, 'code'],
      [5, 'code'],
      [6, 'code'],
      [7, 'fence'],
    ])
  })

  it('keeps a shorter or other fence inside a block as code', () => {
    const kinds = codeLines('````md\n```bash\nls\n```\n````\nafter')
    expect(kinds.get(2)).toBe('code')
    expect(kinds.get(4)).toBe('code')
    expect(kinds.get(5)).toBe('fence')
    expect(kinds.has(6)).toBe(false)
  })
})

describe('codeLines, fences as CommonMark has them', () => {
  it('does not close a block on a fence with an info string', () => {
    const kinds = codeLines('```bash\necho {}\n```json\n{}\n```\nafter')
    expect(kinds.get(3)).toBe('code')
    expect(kinds.get(4)).toBe('code')
    expect(kinds.get(5)).toBe('fence')
    expect(kinds.has(6)).toBe(false)
  })

  it('counts a fence indented up to 3 spaces, not 4', () => {
    expect(codeLines('   ```\nls\n   ```').get(2)).toBe('code')
    expect(codeLines('    ```\nls\n    ```').size).toBe(0)
    // Inside a block, a 4-space one is code, not its end
    const kinds = codeLines('```\n    ```\nls\n```')
    expect(kinds.get(2)).toBe('code')
    expect(kinds.get(4)).toBe('fence')
  })

  it('does not open on backticks with a backtick after them', () => {
    expect(codeLines('``` a `b`\nls').size).toBe(0)
  })
})

describe('hasRunBlock', () => {
  it('finds a Run section with a fenced block', () => {
    expect(hasRunBlock(SKILL)).toBe(true)
  })

  it('needs the block inside the Run section', () => {
    expect(
      hasRunBlock('## Run\n1. Run the tests\n## Checks\n```\nls\n```')
    ).toBe(false)
    expect(hasRunBlock('## Steps\n```\nls\n```')).toBe(false)
  })
})
