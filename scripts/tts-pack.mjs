#!/usr/bin/env node
// Owner script: fetch the pinned VieNeu pack, verify size + sha256 against
// src/tts/vieneu-manifest.ts, and print the `wrangler r2 object put` lines.
// It never runs wrangler and never writes to the repo.
import { createHash } from 'node:crypto'
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'

const BUCKET = 'tu-truyen'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const MANIFEST_PATH = join(ROOT, 'src/tts/vieneu-manifest.ts')

const VIENEU = 'https://huggingface.co/pnnbao-ump/VieNeu-TTS-v3-Turbo/resolve/61b85e3d937fbbacb387714180e8182823512523/onnx_int8/'
const MOSS = 'https://huggingface.co/OpenMOSS-Team/MOSS-Audio-Tokenizer-Nano-ONNX/resolve/ceff0d0749bfb3fa2d61149794ec6feef0d1e1ae/'

// Pinned upstream URLs (vendored vieneu-tts-web dist/files.d.ts MODEL_FILES, commit c085c1d).
const UPSTREAM = {
  dictionary: 'https://raw.githubusercontent.com/pnnbao97/sea-g2p/v0.9.1/python/sea_g2p/sea_g2p.bin',
  heads: `${VIENEU}vieneu_v3_heads.npz`,
  backbone: `${VIENEU}vieneu_backbone_shared.data`,
  prefill: `${VIENEU}vieneu_prefill.onnx`,
  acoustic: `${VIENEU}vieneu_acoustic_cached.onnx`,
  codecMeta: `${MOSS}codec_browser_onnx_meta.json`,
  codec: `${MOSS}moss_audio_tokenizer_decode_step.onnx`,
  codecData: `${MOSS}moss_audio_tokenizer_decode_shared.data`,
}

const USAGE = `Usage: node scripts/tts-pack.mjs [--out <dir>] [--help]

Fetches the 8 pinned VieNeu pack files, checks each size and sha256 against
src/tts/vieneu-manifest.ts, and prints the wrangler lines that upload them to
R2 bucket "${BUCKET}" (keys tts/vieneu-v1/<name>). It never runs wrangler.

Options:
  --out <dir>  download folder (default: <os tmp>/vieneu-v1-pack)
  --help       print this usage and exit
`

function parseManifest(source) {
  const re = /^\s*(\w+): \{ key: '([^']+)', size: (\d+), sha256: '([0-9a-f]{64})' \}/gm
  const entries = []
  for (const m of source.matchAll(re)) {
    entries.push({ name: m[1], key: m[2], size: Number(m[3]), sha256: m[4] })
  }
  return entries
}

function sha256OfFile(path) {
  return new Promise((ok, fail) => {
    const h = createHash('sha256')
    const s = createReadStream(path)
    s.on('data', (c) => h.update(c))
    s.on('error', fail)
    s.on('end', () => ok(h.digest('hex')))
  })
}

async function download(url, dest) {
  const res = await fetch(url)
  if (!res.ok || !res.body) throw new Error(`GET ${url} -> HTTP ${res.status}`)
  await pipeline(Readable.fromWeb(res.body), createWriteStream(dest))
}

async function fileMatches(path, entry) {
  if (!existsSync(path)) return false
  if (statSync(path).size !== entry.size) return false
  return (await sha256OfFile(path)) === entry.sha256
}

async function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE)
    return 0
  }
  const outIdx = argv.indexOf('--out')
  const outDir = outIdx >= 0 ? resolve(argv[outIdx + 1] ?? '') : join(tmpdir(), 'vieneu-v1-pack')
  mkdirSync(outDir, { recursive: true })

  const entries = parseManifest(readFileSync(MANIFEST_PATH, 'utf8'))
  if (entries.length !== 8) throw new Error(`manifest has ${entries.length} entries, expected 8`)
  const total = entries.reduce((n, e) => n + e.size, 0)
  if (total !== 271806804) throw new Error(`manifest sizes sum to ${total}, expected 271806804`)

  const lines = []
  for (const entry of entries) {
    const url = UPSTREAM[entry.name]
    if (!url) throw new Error(`no pinned upstream URL for ${entry.name}`)
    const file = join(outDir, entry.key.split('/').pop())
    if (await fileMatches(file, entry)) {
      process.stderr.write(`ok (cached) ${entry.name}\n`)
    } else {
      process.stderr.write(`fetch ${entry.name} <- ${url}\n`)
      await download(url, file)
      if (!(await fileMatches(file, entry))) {
        rmSync(file, { force: true })
        throw new Error(`${entry.name}: size or sha256 does not match the manifest`)
      }
      process.stderr.write(`ok ${entry.name}\n`)
    }
    lines.push(`wrangler r2 object put ${BUCKET}/${entry.key} --file "${file}" --remote`)
  }
  process.stdout.write(lines.join('\n') + '\n')
  return 0
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code
  },
  (err) => {
    process.stderr.write(`tts-pack: ${err instanceof Error ? err.message : String(err)}\n`)
    process.exitCode = 1
  },
)
