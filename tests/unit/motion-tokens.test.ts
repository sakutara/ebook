import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'

// Motion tokens of knowledge/ui/motion.md live in the @theme block of src/styles/app.css.
// The test reads the stylesheet as text: it is a CSS source, not a module. Vitest runs from the repo root.
const root = process.cwd()
const css = readFileSync(join(root, 'src/styles/app.css'), 'utf8')
const srcDir = join(root, 'src')

function themeBlock(source: string): string {
  const m = source.match(/@theme\s*\{([\s\S]*?)\n\}/)
  if (!m) throw new Error('no @theme block in src/styles/app.css')
  return m[1]
}

function declaredValue(block: string, name: string): string | undefined {
  const esc = name.replace(/[-]/g, '\\-')
  const m = block.match(new RegExp(`(?:^|\\n|;|\\{)\\s*${esc}:\\s*([^;]+);`))
  return m ? m[1].trim() : undefined
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name)
    if (statSync(p).isDirectory()) walk(p, out)
    else if (/\.(ts|tsx|css|html)$/.test(name)) out.push(p)
  }
  return out
}

describe('site-analytics.motion.reduced: motion tokens in @theme', () => {
  const block = themeBlock(css)

  it('site-analytics.motion.reduced declares the duration tokens with the motion.md values', () => {
    expect(declaredValue(block, '--dur-instant')).toBe('100ms')
    expect(declaredValue(block, '--dur-fast')).toBe('150ms')
    expect(declaredValue(block, '--dur-base')).toBe('200ms')
    expect(declaredValue(block, '--dur-slow')).toBe('300ms')
  })

  it('site-analytics.motion.reduced declares the easing tokens with the motion.md values', () => {
    expect(declaredValue(block, '--ease-out')).toBe('cubic-bezier(0.2, 0, 0, 1)')
    expect(declaredValue(block, '--ease-in')).toBe('cubic-bezier(0.4, 0, 1, 1)')
    expect(declaredValue(block, '--ease-in-out')).toBe('cubic-bezier(0.4, 0, 0.2, 1)')
  })

  it('site-analytics.motion.reduced keeps the global prefers-reduced-motion rule that clamps durations', () => {
    const m = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\s*\}/)
    expect(m).not.toBeNull()
    const body = m![1]
    expect(body).toMatch(/animation-duration:\s*0\.01ms\s*!important/)
    expect(body).toMatch(/transition-duration:\s*0\.01ms\s*!important/)
  })

  it('site-analytics.motion.reduced finds only the two known ease-in/ease-out usages in src/ (inline CSS strings, no Tailwind class)', () => {
    const pattern = /(?<![\w-])ease-(in|out)(?![\w-])/
    const hits: string[] = []
    for (const file of walk(srcDir)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      lines.forEach((line, i) => {
        if (pattern.test(line)) {
          hits.push(`${relative(root, file)}:${i + 1}: ${line.trim()}`)
        }
      })
    }
    expect(hits.map((h) => h.replace(/:\d+:/, ':'))).toEqual([
      "src/ui/library/BookSheet.tsx: el.style.transition = 'transform 200ms ease-out'",
      "src/ui/library/BookSheet.tsx: el.style.transition = 'transform 180ms ease-in'",
    ])
  })
})
