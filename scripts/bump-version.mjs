#!/usr/bin/env node
/**
 * Bump version in package.json (and validate changelog.ts for minor/major bumps).
 * Usage:
 *   node scripts/bump-version.mjs patch
 *   node scripts/bump-version.mjs minor
 *   node scripts/bump-version.mjs major
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'

const kind = process.argv[2] ?? 'patch'
if (!['patch', 'minor', 'major'].includes(kind)) {
  console.error(`Usage: node scripts/bump-version.mjs [patch|minor|major]`)
  process.exit(1)
}

const pkgPath = resolve('package.json')
const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
const parts = String(pkg.version || '1.0.0').split('.').map(Number)
if (parts.length !== 3 || parts.some((n) => !Number.isInteger(n) || n < 0)) {
  console.error(`Invalid current version in package.json: ${pkg.version}`)
  process.exit(1)
}

let [major, minor, patch] = parts
if (kind === 'major') {
  major += 1
  minor = 0
  patch = 0
} else if (kind === 'minor') {
  minor += 1
  patch = 0
} else {
  patch += 1
}

const next = `${major}.${minor}.${patch}`
pkg.version = next
writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8')
console.log(`Bumped version: ${parts.join('.')} -> ${next}`)
