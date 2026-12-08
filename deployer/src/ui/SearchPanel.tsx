import { useState } from 'preact/hooks'
import type { SiteSummary } from '../site-summary'
import { ChangedValue } from './LineChart'

/* M7: new data dims the body (M1a opacity, as DevicePanel) and then the new values show; reduced motion = instant. */
const M1A_RELOAD = 'transition-opacity duration-(--dur-fast) ease-(--ease-out) motion-reduce:transition-none'
const CARD = 'grid min-w-0 content-start gap-2 rounded-xl border border-line bg-surface-2 p-4'
const TH = 'px-2 py-2 text-left font-medium text-ink-muted'
const TH_NUM = 'px-2 py-2 text-right font-medium text-ink-muted'
const TD = 'px-2 py-2 tabular-nums'
const TD_NUM = 'px-2 py-2 text-right tabular-nums'
/* The toggle changes colour only: no transition on the checkbox or its row, so the layout never animates. */
const TOGGLE_ROW = 'flex min-h-11 items-center gap-2 text-fluid-sm'
const TOGGLE_ID = 'search-show-singles'
const TOGGLE_LABEL = 'Hiện cả từ chỉ có 1 lượt'
const CAPTION = 'Từ khoá tìm không có kết quả'
const PRIVACY_NOTE = 'Đã lọc email, đường link và dãy số; từ khoá giữ 1 năm.'
const EMPTY = 'Chưa có số liệu'
const EMPTY_TERMS = 'Chưa có từ khoá nào'
const EMPTY_REPEATS = 'Chưa có từ nào lặp lại từ 2 lần'

export interface SearchPanelProps {
  /** `summary.search` of the shared summary; null until the first load succeeds. */
  search: SiteSummary['search'] | null
  /** No row inside the range: the tiles and terms are replaced by "Chưa có số liệu". */
  empty: boolean
  /** The shared request is in flight. */
  loading: boolean
  /** The shared request failed; the banner is rendered by the shell, this panel only dims. */
  error: string | null
  /** Browser is online; offline dims the panel like an error. */
  online: boolean
}

/** A fraction as a whole-percent string, or "—" when the rate is null (zero searches). */
const pct = (share: number | null): string => (share === null ? '—' : `${Math.round(share * 100)} %`)

const fmt = (n: number) => n.toLocaleString('vi-VN')

/**
 * Tìm kiếm panel (W4): search count, zero-result count and rate, and the top 50 zero-result terms.
 * Props only: it makes no request; the shell feeds `search` from the shared summary.
 * Terms are rendered as text nodes, never as HTML.
 */
export function SearchPanel({ search, empty, loading, error, online }: SearchPanelProps) {
  const [showSingles, setShowSingles] = useState(false)
  const pending = search === null && loading && !empty
  const dim = search !== null && (loading || error !== null || !online)
  const showBody = search !== null && !empty

  const terms = search ? (showSingles ? search.allTerms : search.terms) : []
  const emptyTermsText = search && search.allTerms.length === 0 ? EMPTY_TERMS : EMPTY_REPEATS

  return (
    <section data-testid="search-panel" aria-busy={loading} class="grid min-w-0 content-start gap-4">
      <h3 class="font-serif text-fluid-lg font-semibold">Tìm kiếm</h3>

      {pending && <div class="h-32 rounded-lg bg-line/40 lg:h-64" aria-hidden="true" />}

      {empty && <p class="text-fluid-base text-ink-muted">{EMPTY}</p>}

      {showBody && (
        <div
          data-testid="search-body"
          class={`grid min-w-0 content-start gap-4 ${dim ? 'opacity-60' : 'opacity-100'} ${M1A_RELOAD}`}
        >
          <div data-testid="search-split" class="grid min-w-0 content-start gap-6 lg:grid-cols-[1fr_2fr]">
            <div data-testid="search-tiles" class="grid min-w-0 grid-cols-3 content-start gap-3 lg:grid-cols-1">
              <dl data-testid="tile-searches" class={CARD}>
                <dt class="text-fluid-sm text-ink-muted">Lượt tìm</dt>
                <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
                  <ChangedValue text={fmt(search.searches)} index={0} />
                </dd>
              </dl>

              <dl data-testid="tile-zero" class={CARD}>
                <dt class="text-fluid-sm text-ink-muted">Không thấy</dt>
                <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
                  <ChangedValue text={fmt(search.zero)} index={1} />
                </dd>
              </dl>

              <dl data-testid="tile-zero-rate" class={CARD}>
                <dt class="text-fluid-sm text-ink-muted">Tỉ lệ không thấy</dt>
                <dd class="font-serif text-fluid-xl font-semibold tabular-nums text-ink">
                  <ChangedValue text={pct(search.zeroRate)} index={2} />
                </dd>
              </dl>
            </div>

            <div data-testid="search-terms" class="grid min-w-0 content-start gap-3">
              <label class={TOGGLE_ROW}>
                <input
                  id={TOGGLE_ID}
                  type="checkbox"
                  class="size-5 accent-accent"
                  checked={showSingles}
                  onChange={(e) => setShowSingles(e.currentTarget.checked)}
                />
                {TOGGLE_LABEL}
              </label>

              {terms.length === 0 ? (
                <p class="text-fluid-base text-ink-muted">{emptyTermsText}</p>
              ) : (
                <div class="overflow-x-auto">
                  <table class="w-full text-fluid-sm">
                    <caption class="mb-2 text-left text-fluid-sm text-ink-muted">{CAPTION}</caption>
                    <thead>
                      <tr class="border-b border-line">
                        <th scope="col" class={TH_NUM}>
                          #
                        </th>
                        <th scope="col" class={TH}>
                          Từ khoá
                        </th>
                        <th scope="col" class={TH_NUM}>
                          Lượt
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {terms.map((t, i) => (
                        <tr key={t.term} class="border-b border-line/60">
                          <td class={TD_NUM}>{i + 1}</td>
                          <td class={TD}>{t.term}</td>
                          <td class={TD_NUM}>{fmt(t.n)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <p class="text-fluid-sm text-ink-muted">{PRIVACY_NOTE}</p>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
