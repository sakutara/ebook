// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const robotsPath = join(process.cwd(), 'public', 'robots.txt')

describe('robots.txt', () => {
  it('app-shell.robots: allows all crawlers from public/robots.txt', () => {
    const text = readFileSync(robotsPath, 'utf8')
    const lines = text.split(/\r?\n/).map((l) => l.trim())
    expect(lines).toContain('User-agent: *')
    expect(lines).toContain('Allow: /')
  })
})
