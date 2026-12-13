import { useEffect, useRef, useState } from 'preact/hooks'
import type { AppDB, AudioTrack } from '../../db/db'
import { createAudioOut, type AudioOut } from '../../tts/audio-out'
import { createEngineStore, type EngineStore } from '../../tts/engines'
import { systemVoices } from '../../tts/engines/system'
import { TINYVOCA_VOICES } from '../../tts/engines/tinyvoca'
import { prosodyFor } from '../../tts/prosody'
import { cleanAudioPrefs, DEFAULT_AUDIO_PREFS, engineOf, loadAudioPrefs, saveAudioPrefs, type AudioPrefs, type HqDialogueGroup } from '../../tts/prefs'
import { dialoguePool, type VoiceCatalog } from '../../tts/voice-catalog'
import { BUILTIN_VOICE_CATALOG } from '../../tts/voice-catalog-default'
import { createVoiceCatalogRepo } from '../../tts/voice-catalog-repo'
import { BUILTIN_SOUNDS } from '../../tts/sounds'
import { addTrack, deleteTrack } from '../../tts/track-repo'
import type { Utterance, Voice } from '../../tts/types'
import { deletePack, downloadPack, PACK_BYTES, packReady } from '../../tts/voice-pack'
import { Icon, IconButton, IconTextButton } from '../icons/Icon'
import { ProgressBar } from '../ProgressBar'
import { useLiveQuery } from '../useLiveQuery'
import { getHqController, onMetered } from '../../tts/hq-instance'
import { HqVoiceCard } from './HqVoiceCard'
import { useHqVoice } from './useHqVoice'
import type { HqSnapshot } from '../../tts/hq-controller'

const SAMPLE = 'Đêm ấy, mưa rơi rả rích trên mái ngói cũ. Thiếu niên khẽ siết chặt chuôi kiếm, rồi lặng lẽ bước ra ngoài màn mưa.'
const JINGLE_PREVIEW_S = 8

const ROW = 'flex flex-wrap items-center gap-x-3 gap-y-1'
const LABEL = 'w-28 shrink-0 text-fluid-sm text-ink-muted'
const HEAD = 'flex items-center gap-2 text-fluid-base font-semibold'
const HINT = 'text-fluid-sm text-ink-muted'

const mb = (n: number): string => (n / 1048576).toLocaleString('vi-VN', { maximumFractionDigits: 1 })
const errorText = (e: unknown): string => (e instanceof Error ? e.message : String(e))

function Slider(p: {
  label: string
  value: number
  min: number
  max: number
  step: number
  text: string
  /** Every move of the thumb, instead of only its release. */
  live?: boolean
  onValue: (v: number) => void
}) {
  return (
    <label class={ROW}>
      <span class={LABEL}>{p.label}</span>
      <input
        type="range"
        min={p.min}
        max={p.max}
        step={p.step}
        value={p.value}
        aria-label={p.label}
        aria-valuetext={p.text}
        class="min-h-11 min-w-0 flex-1 cursor-pointer accent-accent"
        onInput={p.live ? (e) => p.onValue(Number(e.currentTarget.value)) : undefined}
        onChange={(e) => p.onValue(Number(e.currentTarget.value))}
      />
      <span class="w-12 shrink-0 text-end text-fluid-sm tabular-nums">{p.text}</span>
    </label>
  )
}

/** Voices, reading style, background music and chapter sounds. Used in the reader and in Settings. */
function HqSection(p: { snapshot: HqSnapshot }) {
  const c = getHqController()
  const snapshot = p.snapshot
  if (snapshot.kind === 'hidden') return null
  return (
    <section aria-labelledby="audio-hq" class="flex flex-col gap-2">
      <h3 id="audio-hq" class={HEAD}>
        <Icon name="listen" class="size-5" /> Giọng chất lượng cao
      </h3>
      <HqVoiceCard snapshot={snapshot} actions={c} />
    </section>
  )
}

export function AudioPanel(p: { db: AppDB; onPreview?: () => void }) {
  const { db } = p
  const prefs = useLiveQuery(() => loadAudioPrefs(db), [db], DEFAULT_AUDIO_PREFS)
  const tracks = useLiveQuery(() => db.audioTracks.orderBy('createdAt').toArray(), [db], [] as AudioTrack[])
  const [system, setSystem] = useState<Voice[]>([])
  const [ready, setReady] = useState<boolean | null>(null)
  const [catalog, setCatalog] = useState<VoiceCatalog>(BUILTIN_VOICE_CATALOG)
  const [download, setDownload] = useState<number | null>(null)
  const [confirming, setConfirming] = useState(false)
  const [notice, setNotice] = useState('')
  const [previewing, setPreviewing] = useState('')
  const preview = useRef<{ out: AudioOut; store: EngineStore } | null>(null)
  const hq = useHqVoice(getHqController())
  // The high-quality voice is in use once its pack is ready and the speed check passed. From then
  // the older voice's download, voice list, pitch and dialogue-voice controls would only mislead.
  const hqInUse = hq.kind === 'ready'
  const prefsRef = useRef(prefs)
  prefsRef.current = prefs

  useEffect(() => {
    let cancelled = false
    void systemVoices().then((v) => !cancelled && setSystem(v))
    void packReady().then((r) => !cancelled && setReady(r))
    void createVoiceCatalogRepo({ db, baseUrl: '', presets: new Set() })
      .current()
      .then((c) => !cancelled && setCatalog(c))
      .catch(() => {})
    return () => {
      cancelled = true
      endPreview()
    }
  }, [])

  const set = (patch: Partial<AudioPrefs>): void => {
    const next = cleanAudioPrefs({ ...prefsRef.current, ...patch })
    prefsRef.current = next
    void saveAudioPrefs(db, next).catch((e) => setNotice(errorText(e)))
  }

  function endPreview(): void {
    preview.current?.out.close()
    preview.current?.store.destroy()
    preview.current = null
    setPreviewing('')
  }

  /** One sample at a time; pressing the same button again stops it. */
  function runPreview(key: string, play: (out: AudioOut, store: EngineStore) => Promise<void>): void {
    const same = previewing === key
    endPreview()
    if (same) return
    p.onPreview?.()
    const mine = { out: createAudioOut(db), store: createEngineStore() }
    preview.current = mine
    mine.out.unlock()
    mine.out.setVolumes(prefsRef.current)
    setPreviewing(key)
    setNotice('')
    play(mine.out, mine.store)
      .catch((e) => preview.current === mine && setNotice(errorText(e)))
      .finally(() => {
        if (preview.current === mine) endPreview()
      })
  }

  const previewVoice = (voice: string): void =>
    runPreview(`voice:${voice}`, async (out, store) => {
      const engine = await store.engineFor(engineOf(voice))
      const u = { text: SAMPLE, pause: 'sentence', heading: false, dialogue: false } as Utterance
      const params = prosodyFor(u, { ...prefsRef.current, voice })
      if (engine.kind === 'live') await engine.speak(SAMPLE, { ...params, volume: prefsRef.current.voiceVolume })
      else await out.playVoice(await engine.synth(SAMPLE, params), 0.2)
    })

  const previewSound = (kind: AudioTrack['kind'], id: string): void =>
    runPreview(`${kind}:${id}`, async (out) => {
      if (kind === 'jingle') return out.playJingle(id)
      await out.setMusic(id)
      out.fadeMusic(true)
      await out.wait(JINGLE_PREVIEW_S)
    })

  const getPack = async (): Promise<void> => {
    setConfirming(false)
    setNotice('')
    setDownload(0)
    try {
      await downloadPack(setDownload)
      setReady(true)
    } catch (e) {
      setNotice(navigator.onLine ? `Không tải được giọng đọc: ${errorText(e)}` : 'Cần kết nối mạng để tải giọng đọc lần đầu')
    } finally {
      setDownload(null)
    }
  }

  const dropPack = async (): Promise<void> => {
    await deletePack()
    setReady(false)
  }

  const addFile = async (kind: AudioTrack['kind'], input: HTMLInputElement): Promise<void> => {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    try {
      const t = await addTrack(db, kind, file)
      set(kind === 'music' ? { music: t.id } : { jingle: t.id })
      setNotice('')
    } catch (e) {
      setNotice(errorText(e))
    }
  }

  const voiceRow = (v: Voice, usable: boolean) => (
    <li key={v.id} class="flex items-center gap-2">
      <label class="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
        <input
          type="radio"
          name="audio-voice"
          class="size-5 shrink-0 accent-accent"
          checked={prefs.voice === v.id}
          onChange={() => set({ voice: v.id })}
        />
        <span class="min-w-0">
          <span class="block truncate text-fluid-base">{v.name}</span>
          <span class={`block truncate ${HINT}`}>{v.description}</span>
        </span>
      </label>
      <IconButton
        icon={previewing === `voice:${v.id}` ? 'pause' : 'play'}
        label={`Nghe thử giọng ${v.name}`}
        disabled={!usable}
        onClick={() => previewVoice(v.id)}
      />
    </li>
  )

  const soundList = (kind: AudioTrack['kind'], chosen: string, choose: (id: string) => void) => {
    const own = tracks.filter((t) => t.kind === kind)
    const rows: { id: string; name: string; hint: string; own: boolean }[] = [
      { id: '', name: 'Không dùng', hint: '', own: false },
      ...BUILTIN_SOUNDS.filter((s) => s.kind === kind).map((s) => ({ id: s.id, name: s.name, hint: 'Có sẵn', own: false })),
      ...own.map((t) => ({ id: t.id, name: t.name, hint: `Của bạn · ${mb(t.size)} MB`, own: true })),
    ]
    return (
      <ul class="flex flex-col">
        {rows.map((r) => (
          <li key={r.id} class="flex items-center gap-2">
            <label class="flex min-h-11 min-w-0 flex-1 cursor-pointer items-center gap-3">
              <input
                type="radio"
                name={`audio-${kind}`}
                class="size-5 shrink-0 accent-accent"
                checked={chosen === r.id}
                onChange={() => choose(r.id)}
              />
              <span class="min-w-0 truncate text-fluid-base">{r.name}</span>
              {r.hint && <span class={`shrink-0 ${HINT}`}>{r.hint}</span>}
            </label>
            {r.own && (
              <IconButton
                icon="trash"
                label={`Xoá ${r.name}`}
                variant="danger"
                onClick={() => {
                  endPreview()
                  void deleteTrack(db, r.id).catch((e) => setNotice(errorText(e)))
                }}
              />
            )}
            {r.id !== '' && (
              <IconButton
                icon={previewing === `${kind}:${r.id}` ? 'pause' : 'play'}
                label={`Nghe thử ${r.name}`}
                onClick={() => previewSound(kind, r.id)}
              />
            )}
          </li>
        ))}
      </ul>
    )
  }

  const addButton = (kind: AudioTrack['kind'], label: string) => (
    <label class="inline-flex min-h-11 w-fit cursor-pointer items-center gap-2 rounded-full px-4 text-fluid-sm font-medium hover:bg-surface-2 focus-within:outline-2 focus-within:outline-accent">
      <Icon name="import" />
      {label}
      <input
        type="file"
        accept="audio/*"
        class="sr-only"
        aria-label={label}
        onChange={(e) => void addFile(kind, e.currentTarget)}
      />
    </label>
  )

  const sameEngine = [...TINYVOCA_VOICES, ...system].filter((v) => v.engine === engineOf(prefs.voice))
  const pctText = (v: number): string => `${Math.round(v * 100)}%`

  return (
    <div class="flex flex-col gap-5">
      {!hqInUse && (
      <section aria-labelledby="audio-voices" class="flex flex-col gap-2">
        <h3 id="audio-voices" class={HEAD}>
          <Icon name="listen" class="size-5" /> Giọng đọc
        </h3>
        {ready === false && download === null && (
          <div class="flex flex-col items-start gap-2 rounded-xl border border-line bg-surface-2 px-3 py-2">
            <p class="text-fluid-sm">
              Giọng đọc chạy ngay trên máy, không cần mạng sau khi tải. Cần tải một lần khoảng {Math.round(PACK_BYTES / 1048576)} MB.
            </p>
            {confirming ? (
              <>
                <p class="text-fluid-sm">
                  Tải {Math.round(PACK_BYTES / 1048576)} MB về máy?
                  {onMetered() && ' Bạn đang dùng dữ liệu di động hoặc chế độ tiết kiệm dữ liệu, nên cân nhắc tải khi có Wi-Fi.'}
                </p>
                <div class="flex flex-wrap gap-2">
                  <IconTextButton icon="download" label="Đồng ý tải" variant="primary" onClick={() => void getPack()} />
                  <IconTextButton icon="close" label="Để sau" onClick={() => setConfirming(false)} />
                </div>
              </>
            ) : (
              <IconTextButton icon="download" label="Tải giọng đọc" variant="primary" onClick={() => setConfirming(true)} />
            )}
          </div>
        )}
        {download !== null && (
          <div class="flex flex-col gap-1">
            <p class={HINT}>Đang tải giọng đọc…</p>
            <ProgressBar percent={Math.round(download * 100)} />
          </div>
        )}
        <ul class="flex flex-col">
          {TINYVOCA_VOICES.map((v) => voiceRow(v, ready === true))}
          {system.map((v) => voiceRow(v, true))}
        </ul>
        {ready && (
          <div class="flex flex-wrap items-center justify-between gap-2">
            <p class={HINT}>Đã tải bộ giọng đọc ({Math.round(PACK_BYTES / 1048576)} MB)</p>
            <IconTextButton icon="trash" label="Xoá bộ giọng" variant="danger" onClick={() => void dropPack()} />
          </div>
        )}
      </section>
      )}
      <HqSection snapshot={hq} />

      <section aria-labelledby="audio-style" class="flex flex-col gap-1">
        <h3 id="audio-style" class={HEAD}>
          <Icon name="sliders" class="size-5" /> Cách đọc
        </h3>
        <Slider
          label="Tốc độ"
          value={prefs.rate}
          min={0.7}
          max={1.5}
          step={0.05}
          text={`${prefs.rate.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}×`}
          onValue={(rate) => set({ rate })}
        />
        {!hqInUse && (
        <Slider
          label="Cao độ"
          value={prefs.pitch}
          min={-3}
          max={3}
          step={0.5}
          text={prefs.pitch.toLocaleString('vi-VN', { signDisplay: 'exceptZero' })}
          onValue={(pitch) => set({ pitch })}
        />
        )}
        <div class={ROW}>
          <span class={LABEL}>Nhấn nhá</span>
          <button
            type="button"
            role="switch"
            aria-checked={prefs.expressive}
            aria-label="Nhấn nhá theo câu hỏi, câu cảm, lời thoại và tiêu đề"
            onClick={() => set({ expressive: !prefs.expressive })}
            class="min-h-11 flex-1 cursor-pointer rounded-full border border-line bg-surface-2 text-fluid-sm font-medium text-ink-muted transition-colors aria-checked:border-accent aria-checked:bg-accent aria-checked:text-on-accent"
          >
            {prefs.expressive ? 'Bật' : 'Tắt'}
          </button>
        </div>
        {!hqInUse && (
        <label class={ROW}>
          <span class={LABEL}>Giọng lời thoại</span>
          <select
            aria-label="Giọng lời thoại"
            class="field min-w-0 flex-1 text-fluid-sm"
            value={prefs.dialogueVoice}
            onChange={(e) => set({ dialogueVoice: e.currentTarget.value })}
          >
            <option value="">Giống giọng kể</option>
            {sameEngine
              .filter((v) => v.id !== prefs.voice)
              .map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                </option>
              ))}
          </select>
        </label>
        )}
        {hqInUse && (
          <section aria-labelledby="audio-dialogue" class="flex flex-col gap-2">
            <h3 id="audio-dialogue" class={HEAD}>
              Giọng lời thoại
            </h3>
            {(
              [
                { key: 'male_young', label: 'Nam trẻ', gender: 'male', age: 'young' },
                { key: 'female_young', label: 'Nữ trẻ', gender: 'female', age: 'young' },
                { key: 'male_old', label: 'Nam già', gender: 'male', age: 'old' },
                { key: 'female_old', label: 'Nữ già', gender: 'female', age: 'old' },
              ] as const satisfies readonly { key: HqDialogueGroup; label: string; gender: 'male' | 'female'; age: 'young' | 'old' }[]
            ).map(({ key, label, gender, age }) => {
              const matchIds = new Set(dialoguePool(catalog, gender, age))
              const matching = catalog.voices.filter((v) => matchIds.has(v.id))
              const others = catalog.voices.filter((v) => v.roles.includes('dialogue') && !matchIds.has(v.id))
              const selected = prefs.hqDialogueVoices?.[key] ?? ''
              return (
                <div key={key} class="flex min-w-0 items-center gap-2">
                  <label class="flex min-w-0 flex-1 items-center gap-2">
                    <span class={LABEL}>{label}</span>
                    <select
                      aria-label={label}
                      class="field min-w-0 flex-1 text-fluid-sm"
                      value={selected}
                      onChange={(e) =>
                        set({
                          hqDialogueVoices: {
                            ...prefs.hqDialogueVoices,
                            [key]: e.currentTarget.value,
                          },
                        })
                      }
                    >
                      <option value="">Tự động (ngẫu nhiên theo nhân vật)</option>
                      {matching.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.preset}
                        </option>
                      ))}
                      {others.length > 0 && (
                        <optgroup label="Giọng khác">
                          {others.map((v) => (
                            <option key={v.id} value={v.id}>
                              {v.preset}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  <button
                    type="button"
                    class="btn-ghost shrink-0 px-3 text-fluid-sm"
                    disabled={!selected}
                    onClick={() => selected && previewVoice(selected)}
                  >
                    Nghe
                  </button>
                </div>
              )
            })}
          </section>
        )}
        <Slider label="Âm lượng giọng" live value={prefs.voiceVolume} min={0} max={1} step={0.05} text={pctText(prefs.voiceVolume)} onValue={(voiceVolume) => set({ voiceVolume })} />
      </section>

      <section aria-labelledby="audio-music" class="flex flex-col gap-1">
        <h3 id="audio-music" class={HEAD}>
          <Icon name="music" class="size-5" /> Nhạc nền
        </h3>
        {soundList('music', prefs.music, (music) => set({ music }))}
        <Slider label="Âm lượng nhạc" live value={prefs.musicVolume} min={0} max={1} step={0.05} text={pctText(prefs.musicVolume)} onValue={(musicVolume) => set({ musicVolume })} />
        {addButton('music', 'Thêm nhạc nền (tối đa 25 MB)')}
      </section>

      <section aria-labelledby="audio-jingle" class="flex flex-col gap-1">
        <h3 id="audio-jingle" class={HEAD}>
          <Icon name="chapter-next" class="size-5" /> Nhạc chuyển chương
        </h3>
        {soundList('jingle', prefs.jingle, (jingle) => set({ jingle }))}
        <Slider label="Âm lượng chuyển" live value={prefs.jingleVolume} min={0} max={1} step={0.05} text={pctText(prefs.jingleVolume)} onValue={(jingleVolume) => set({ jingleVolume })} />
        {addButton('jingle', 'Thêm nhạc chuyển chương (tối đa 3 MB)')}
        <p class={HINT}>Phát tối đa 15 giây rồi đọc tiếp. Nhạc bạn thêm chỉ nằm trên máy này.</p>
      </section>

      <p role="alert" class="text-fluid-sm text-danger empty:hidden">
        {notice}
      </p>
    </div>
  )
}
