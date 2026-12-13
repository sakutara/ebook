import { useEffect, useRef, useState } from 'preact/hooks'
import type { AppDB } from '../../db/db'
import { genreKey } from '../../domain/genre'
import { loadBookVoices, resetBookNarrator, setBookNarrator, type BookVoicesV1 } from '../../tts/book-voices'
import { TINYVOCA_VOICES } from '../../tts/engines/tinyvoca'
import type { Glossary, GlossaryCharacter } from '../../tts/glossary'
import { getHqController } from '../../tts/hq-instance'
import { DEFAULT_AUDIO_PREFS, loadAudioPrefs, saveAudioPrefs } from '../../tts/prefs'
import type { EngineName } from '../../tts/types'
import { dialoguePool, narratorFor, type VoiceCatalog, type VoiceEntry } from '../../tts/voice-catalog'
import { HqVoiceCard } from '../audio/HqVoiceCard'
import { useHqVoice } from '../audio/useHqVoice'
import { Icon, IconButton } from '../icons/Icon'
import { showToast } from '../toast-store'
import { useLiveQuery } from '../useLiveQuery'

/** Injected preview synth: `play` resolves once rendering is done and audio is playing. */
export interface VoicePreview {
  play(voiceId: string, onEnd: () => void): Promise<void>
  stop(): void
}

/**
 * Props:
 * - db: app database (book voices and audio prefs live in `settings`)
 * - slug: the book (key `audio.book.<slug>`)
 * - genres: the book's genres, in order (for the default narrator)
 * - catalog: the voice catalog (stored or built-in copy)
 * - engine: the narrator's engine; 'vieneu' = Turbo, anything else = the TinyVoca variant
 * - preview: injected preview synth (the real engine call is wired by the caller)
 * - pauseChapter: called when a preview starts, so a playing chapter pauses
 * - onClose: Esc and the close button; the caller returns focus to the chip
 */
export interface BookVoiceSheetProps {
  db: AppDB
  slug: string
  genres: string[]
  catalog: VoiceCatalog
  engine: EngineName
  preview: VoicePreview
  pauseChapter?: () => void
  onClose: () => void
  /** Called after the book's narrator was written or reset (the running session re-reads it). */
  onChange?: () => void
  /** Loaded character glossary for this book (optional). */
  glossary?: Glossary | null
  /** Assigned voice IDs keyed by canonical character name. */
  characterVoices?: Record<string, string>
  /** Called when the user picks a different voice for a character. */
  onChangeCharacterVoice?: (name: string, voiceId: string) => void
  /** Called when the user resets voices to default. */
  onResetVoices?: () => void
}

type PreviewState = 'idle' | 'rendering' | 'playing'

const HEAD = 'text-fluid-sm font-semibold text-ink-soft'
const SELECT =
  'min-h-11 w-full min-w-0 rounded-xl border border-line bg-surface px-3 text-fluid-base text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent'
const FADE = 'absolute inset-0 m-auto size-5 transition-opacity duration-(--dur-instant) ease-(--ease-out) motion-reduce:transition-none'

function voiceLabel(v: VoiceEntry): string {
  return `${v.preset} · ${v.gender === 'male' ? 'Nam' : 'Nữ'} ${v.age === 'young' ? 'trẻ' : 'già'}`
}

function characterBadge(c: GlossaryCharacter): string {
  const g = c.gender === 'male' ? 'Nam' : 'Nữ'
  if (!c.age) return g
  return `${g} ${c.age === 'young' ? 'trẻ' : 'già'}`
}

function PreviewButton(p: { state: PreviewState; onToggle: () => void }) {
  const label = p.state === 'rendering' ? 'Đang tạo…' : p.state === 'playing' ? 'Đang nghe thử' : 'Nghe thử'
  const on = p.state === 'playing'
  return (
    <button
      type="button"
      aria-pressed={on}
      disabled={p.state === 'rendering'}
      onClick={p.onToggle}
      class="inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full px-4 text-fluid-sm font-medium hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"
    >
      <span class="relative inline-block size-5" aria-hidden="true">
        <span data-icon="play" class={`${FADE} ${on ? 'opacity-0' : 'opacity-100'}`}>
          <Icon name="play" class="size-5" />
        </span>
        <span data-icon="pause" class={`${FADE} ${on ? 'opacity-100' : 'opacity-0'}`}>
          <Icon name="pause" class="size-5" />
        </span>
      </span>
      <span>{label}</span>
    </button>
  )
}

function HqSection() {
  const c = getHqController()
  const snapshot = useHqVoice(c)
  if (snapshot.kind === 'hidden') return null
  return (
    <section aria-labelledby="bvs-hq" class="flex flex-col gap-2">
      <h3 id="bvs-hq" class={HEAD}>
        Giọng chất lượng cao
      </h3>
      <HqVoiceCard snapshot={snapshot} actions={c} />
    </section>
  )
}

export function BookVoiceSheet(p: BookVoiceSheetProps) {
  const { db, slug, catalog, engine, preview } = p
  const turbo = engine === 'vieneu'
  const book = useLiveQuery<BookVoicesV1 | null>(() => loadBookVoices(db, slug), [db, slug], null)
  const prefs = useLiveQuery(() => loadAudioPrefs(db), [db], DEFAULT_AUDIO_PREFS)
  const [state, setState] = useState<PreviewState>('idle')
  const [previewKey, setPreviewKey] = useState<string>('narrator')
  const [failed, setFailed] = useState(false)
  const token = useRef(0)
  const closeRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    closeRef.current?.querySelector('button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') p.onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      token.current++
      preview.stop()
      opener?.focus?.()
    }
  }, [])

  const narrators = catalog.voices.filter((v) => v.roles.includes('narrator'))
  const defaultId = narratorFor(catalog, p.genres)
  const defaultVoice = catalog.voices.find((v) => v.id === defaultId)
  const mapped = new Set(Object.keys(catalog.narrators.genres).map(genreKey))
  const genre = p.genres.find((g) => mapped.has(genreKey(g)))
  const defaultLabel = `${defaultVoice?.preset ?? defaultId} — mặc định${genre ? `: ${genre}` : ''}`

  const chosen = book?.narrator !== undefined && narrators.some((v) => v.id === book.narrator) ? book.narrator : ''
  const selected = turbo ? chosen : prefs.voice
  const previewId = turbo ? (chosen || defaultId) : prefs.voice

  function togglePreview(id: string, key: string) {
    if (state !== 'idle' && previewKey === key) {
      token.current++
      preview.stop()
      setState('idle')
      return
    }
    if (state !== 'idle') preview.stop()
    const mine = ++token.current
    setPreviewKey(key)
    setFailed(false)
    setState('rendering')
    p.pauseChapter?.()
    preview
      .play(id, () => {
        if (token.current === mine) setState('idle')
      })
      .then(() => {
        if (token.current === mine) setState('playing')
      })
      .catch(() => {
        if (token.current !== mine) return
        setState('idle')
        setFailed(true)
      })
  }

  function toggle() {
    togglePreview(previewId, 'narrator')
  }

  function onNarrator(value: string) {
    if (turbo) {
      void (value === '' ? resetBookNarrator(db, slug) : setBookNarrator(db, slug, value)).then(() => p.onChange?.())
    } else {
      void saveAudioPrefs(db, { ...prefs, voice: value })
    }
  }

  async function reset() {
    await resetBookNarrator(db, slug)
    p.onResetVoices?.()
    p.onChange?.()
    showToast('Đã đặt lại giọng mặc định')
  }

  return (
    <div
      role="dialog"
      aria-label="Giọng đọc cho truyện này"
      class="fixed inset-x-0 bottom-0 z-30 flex max-h-[80dvh] flex-col rounded-t-3xl border border-line bg-surface text-ink shadow-float lg:inset-x-auto lg:right-4 lg:bottom-4 lg:w-96 lg:rounded-3xl"
    >
      <div ref={closeRef} class="flex items-center justify-between gap-2 p-gutter pb-2">
        <h2 class="text-fluid-lg font-semibold">Giọng đọc cho truyện này</h2>
        <IconButton icon="close" label="Đóng" onClick={p.onClose} />
      </div>
      <div class="flex flex-col gap-4 overflow-y-auto overscroll-contain p-gutter pt-0 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <section class="flex flex-col gap-2">
          <label for="bvs-narrator" class={HEAD}>
            Người kể chuyện
          </label>
          <select
            id="bvs-narrator"
            aria-label="Người kể chuyện"
            class={SELECT}
            value={selected}
            onChange={(e) => onNarrator(e.currentTarget.value)}
          >
            {turbo ? (
              <>
                <option value="">{defaultLabel}</option>
                {narrators.map((v) => (
                  <option key={v.id} value={v.id}>
                    {voiceLabel(v)}
                  </option>
                ))}
              </>
            ) : (
              TINYVOCA_VOICES.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))
            )}
          </select>
          <div class="flex justify-end">
            <PreviewButton state={previewKey === 'narrator' ? state : 'idle'} onToggle={toggle} />
          </div>
          {failed && (
            <p role="alert" class="text-fluid-sm text-danger">
              Không nghe thử được. Thử lại sau.
            </p>
          )}
          {!turbo && (
            <p class="text-fluid-sm text-ink-soft">
              Đang dùng giọng dự phòng. Tải giọng chất lượng cao để chọn giọng nhân vật.
            </p>
          )}
        </section>
        <button
          type="button"
          onClick={() => void reset()}
          class="inline-flex min-h-11 cursor-pointer items-center justify-center self-start rounded-full px-4 text-fluid-sm font-medium hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
        >
          Về mặc định
        </button>
        {turbo && p.glossary && p.glossary.characters.length > 0 && (
          <section aria-labelledby="bvs-chars" class="flex flex-col gap-3">
            <h3 id="bvs-chars" class={HEAD}>
              Nhân vật
            </h3>
            {[...p.glossary.characters]
              .sort((a, b) => a.name.localeCompare(b.name, 'vi'))
              .map((c) => {
                const poolIds = dialoguePool(catalog, c.gender, c.age)
                const poolSet = new Set(poolIds)
                const poolVoices = poolIds
                  .map((id) => catalog.voices.find((v) => v.id === id))
                  .filter((v): v is VoiceEntry => v !== undefined)
                const otherVoices = catalog.voices.filter((v) => v.roles.includes('dialogue') && !poolSet.has(v.id))
                const assigned = p.characterVoices?.[c.name] ?? poolVoices[0]?.id ?? ''
                const key = `char:${c.name}`
                const busy = previewKey === key && state === 'rendering'
                const playing = previewKey === key && state === 'playing'
                return (
                  <div key={c.name} class="flex flex-col gap-1.5">
                    <div class="flex items-center justify-between gap-2">
                      <span class="truncate text-fluid-sm font-medium text-ink">{c.name}</span>
                      <span class="shrink-0 rounded-full bg-surface-2 px-2 py-0.5 text-fluid-xs text-ink-soft">
                        {characterBadge(c)}
                      </span>
                    </div>
                    <div class="flex items-center gap-2">
                      <select
                        aria-label={`Giọng cho ${c.name}`}
                        class={`${SELECT} flex-1`}
                        value={assigned}
                        onChange={(e) => p.onChangeCharacterVoice?.(c.name, e.currentTarget.value)}
                      >
                        {poolVoices.map((v) => (
                          <option key={v.id} value={v.id}>
                            {voiceLabel(v)}
                          </option>
                        ))}
                        {otherVoices.length > 0 && (
                          <optgroup label="Giọng khác">
                            {otherVoices.map((v) => (
                              <option key={v.id} value={v.id}>
                                {voiceLabel(v)}
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                      <button
                        type="button"
                        disabled={busy || !assigned}
                        onClick={() => assigned && togglePreview(assigned, key)}
                        class="inline-flex min-h-11 shrink-0 cursor-pointer items-center justify-center rounded-full px-3 text-fluid-sm font-medium hover:bg-surface-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        {busy ? 'Đang tạo…' : playing ? 'Đang nghe' : 'Nghe'}
                      </button>
                    </div>
                  </div>
                )
              })}
          </section>
        )}
        {turbo && (!p.glossary || p.glossary.characters.length === 0) && (
          <p class="text-fluid-sm text-ink-soft">
            Truyện chưa có danh sách nhân vật — lời thoại đọc bằng giọng kể chuyện.
          </p>
        )}
        <HqSection />
        <div class="flex items-center justify-between gap-3">
          <span id="bvs-hq-switch" class="text-fluid-base">
            Dùng giọng chất lượng cao
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.hq}
            aria-label="Dùng giọng chất lượng cao"
            onClick={() => void saveAudioPrefs(db, { ...prefs, hq: !prefs.hq })}
            class="relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            <span
              aria-hidden="true"
              class={`relative block h-6 w-11 rounded-full transition-colors duration-(--dur-instant) motion-reduce:transition-none ${prefs.hq ? 'bg-accent' : 'bg-line'}`}
            >
              <span
                class={`absolute top-0.5 left-0.5 size-5 rounded-full bg-surface transition-transform duration-(--dur-instant) motion-reduce:transition-none ${prefs.hq ? 'translate-x-5' : 'translate-x-0'}`}
              />
            </span>
          </button>
        </div>
        {prefs.hq && (
          <div class="flex items-center justify-between gap-3">
            <span class="flex flex-col">
              <span id="bvs-saver-switch" class="text-fluid-base">
                Tiết kiệm pin
              </span>
              <span class="text-fluid-sm opacity-75">Người dẫn chuyện dùng giọng thường, chỉ lời thoại dùng giọng chất lượng cao</span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={prefs.hqSaver}
              aria-label="Tiết kiệm pin"
              onClick={() => void saveAudioPrefs(db, { ...prefs, hqSaver: !prefs.hqSaver })}
              class="relative inline-flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <span
                aria-hidden="true"
                class={`relative block h-6 w-11 rounded-full transition-colors duration-(--dur-instant) motion-reduce:transition-none ${prefs.hqSaver ? 'bg-accent' : 'bg-line'}`}
              >
                <span
                  class={`absolute top-0.5 left-0.5 size-5 rounded-full bg-surface transition-transform duration-(--dur-instant) motion-reduce:transition-none ${prefs.hqSaver ? 'translate-x-5' : 'translate-x-0'}`}
                />
              </span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
