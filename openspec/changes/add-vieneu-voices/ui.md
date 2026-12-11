# UI — add-vieneu-voices

- BR wireframes: `proposal.md` → `## Wireframes`.
- Rules: `~/.claude/skills/orchestra/references/wireframes-motion.md`.
- Style, palette and type: `knowledge/ui/` (reader: `knowledge/ui/reader.md`; deployer:
  `knowledge/ui/stats-dashboard.md`). Motion tokens: `knowledge/ui/motion.md`.
- Existing classes and roles: surfaces `bg-surface`, `bg-surface-2`, `border-line`; text
  `text-ink`, `text-ink-muted`, `text-danger`; accent `bg-accent text-on-accent`; spacing
  `p-gutter`; type `text-fluid-sm`, `text-fluid-lg`; sheet `rounded-3xl shadow-float`.
- **No new icons.** Reused: `listen` (voice chip), `play`/`pause` (preview), `download`,
  `trash`, `retry`, `close`, `info`.
- Every action that has an icon also has a text label or an `aria-label`, per decision 0006.

## Screens

### W1 Reader listen bar: voice chip and speaker label (AC5, AC6, AC9, AC13; P3 label AC10)

Components: `ListenBar` (existing; adds a chip and a speaker line) · `Toast` (existing,
`showToast`).

Narrow (375):
```
+--------------------------------------+
| ...text, current sentence highlit... |
|                                      |
|   ( |<  ‹  [ ▶ ]  ›  >| )            |  ← existing pill (unchanged)
|   [◉ Thiện Minh · mặc định]  HQ      |  ← chip (button) + engine badge
|   Trần Mộ · Hải Đăng                 |  ← speaker line, P3, only on a marked line
+--------------------------------------+
 toast (existing position): "Đã chuyển sang giọng chất lượng cao" / "Đã chuyển sang giọng dự phòng"
```

Wide (1280): same component. The pill stays centred at the bottom of the reader column; there
is no other layout change.

Details:
- **Chip.** Shows the narrator's name, plus `· mặc định` when it is the genre default (AC9).
  - It is a `button` that opens W2, `aria-haspopup="dialog"`.
  - Accessible name: "Giọng đọc: Thiện Minh, mặc định theo thể loại".
  - Size `min-h-11`, type `text-fluid-sm`, `rounded-full border border-current/10`.
- **Engine badge.**
  - "HQ" (`aria-label="Giọng chất lượng cao"`) while Turbo plays.
  - "Dự phòng" while the fallback plays after a failure.
  - Nothing on a plain TinyVoca session.
  - Inline text, not interactive.
- **Speaker line** (P3).
  - `<p aria-live="off" class="text-center text-fluid-sm opacity-75">`, text
    "<character> · <voice>".
  - It shows only while the playing utterance has a resolved speaker, and is otherwise hidden
    (`empty:hidden`).
  - It is not announced: the voice itself carries the change, so announcing every line would be
    noise.

Focus order: existing pill buttons → chip → (the badge is not focusable).

States:
- W1a Turbo: chip and HQ badge.
- W1b TinyVoca:
  - The chip shows the TinyVoca voice name (e.g. "Quỳnh Anh"), with no "mặc định".
  - The chip still opens W2, which shows the TinyVoca variant.
- W1c loading engine (upgrade pre-load): no change. Playback continues on the old engine (no
  spinner).
- W1d after a fallback: "Dự phòng" badge and the toast. The next session tries Turbo again.

**Page follow (design §Q, P1) — no new component.**
- The existing away buttons stay as they are: "Về chỗ đang đọc" (`locate`) and "Đọc từ trang
  này" (`listen`), in the pill and in the full bar (`src/ui/reader/ListenBar.tsx`). No new
  "Quay lại vị trí đang đọc" chip is added; the existing one already does that.
- What changes is when they show:
  - a tap that opens or closes the menu no longer makes them appear (it was a bug);
  - they appear after a real page turn by the reader, as today;
  - they disappear by themselves when the reader turns back to the page being read
    (auto-resume), with no toast and no announcement (the voice continuing is the feedback).
- The page turn the voice makes is foliate's normal non-animated page change (the renderer has
  no `animated` attribute), so there is no new motion row. A mid-sentence turn uses the same
  change.
- Focus: an automatic page turn never moves focus. If focus was on an away button that
  disappears on auto-resume, focus moves to the play/pause button of the same bar.

### W2 Voice sheet, per book (AC8, AC9, AC13; character rows P3)

Components: `BookVoiceSheet` (new, `src/ui/reader/BookVoiceSheet.tsx`). It reuses the
`AudioSheet` frame classes (`role="dialog"`, bottom sheet on narrow, right panel `lg:w-96` on
wide) · `HqVoiceCard` (W3, embedded) · native `<select>` for the voice lists (the platform
picker on phones).

Narrow (375):
```
+--------------------------------------+
| Giọng đọc cho truyện này         [x] |
| Người kể chuyện                      |
| [Thiện Minh — mặc định: Tiên hiệp v] |
|                    [▶ Nghe thử]      |
| Nhân vật                             |  ← P3; hidden without a glossary
| Trần Mộ   Nam trẻ                    |
| [Hải Đăng v]          [▶ Nghe thử]   |
| Lâm Nhi   Nữ trẻ                     |
| [Trúc Ly v]           [▶ Nghe thử]   |
| [Về mặc định]                        |
|--------------------------------------|
| Giọng chất lượng cao: đã tải  [Xoá]  |  ← or the W3 card
| [ ] Dùng giọng chất lượng cao        |  ← switch (AC7)
+--------------------------------------+
```

Wide (1280): same content in the right-hand panel `lg:w-96`. Character rows put the select and
the preview on one line (`grid-cols-[1fr_auto]`).

Details:
- **Narrator select.** Its options are the catalog voices with role narrator, labelled
  "<name> · <Nam|Nữ> <trẻ|già>". The default option reads "<name> — mặc định: <genre>" (or
  "— mặc định" when the genre is not mapped).
  - Choosing it writes `audio.book.<slug>.narrator`, and the change applies from the next
    sentence (AC13).
- **Character rows (P3).** One row per glossary character the book uses, sorted by name. The
  label is "<name>" plus the group text.
  - The options are the `dialoguePool` for that gender and age. If the reader picks outside the
    group, the voice is still allowed: the list shows "Giọng khác" below a separator, with all
    dialogue voices.
- **Nghe thử.** Renders the sample sentence with that voice, using the current engine
  (requires Turbo). It is a toggle button with `aria-pressed`, and only one preview plays at a
  time. Preview while a chapter is playing: the chapter pauses, as `AudioPanel`'s preview does
  today (`onPreview`).
- **Về mặc định** resets the narrator and the characters the reader chose (design G). A toast:
  "Đã đặt lại giọng mặc định".
- **HQ switch** `role="switch"`, "Dùng giọng chất lượng cao". It writes `prefs.hq`. Off means
  the switch happens at the current sentence (AC7).

Focus order: close → narrator select → its Nghe thử → each character select → its Nghe thử →
Về mặc định → HQ section controls.
Esc closes the sheet. Closing returns focus to the chip.

States:
- **W2a TinyVoca (AC8):**
  - The narrator select lists the 3 TinyVoca voices and writes `prefs.voice`, i.e. the
    existing global setting.
  - The note reads: "Đang dùng giọng dự phòng. Tải giọng chất lượng cao để chọn giọng nhân vật."
  - The character rows are hidden.
  - The W3 card is shown (if the device is eligible).
- **W2b no glossary** (Turbo): the "Nhân vật" header is replaced by the note "Truyện chưa có
  danh sách nhân vật — lời thoại đọc bằng giọng kể chuyện."
- **W2c preview rendering:** the button label reads "Đang tạo…" and the button is disabled for
  the first render. Then it shows "Đang nghe thử" with `aria-pressed=true`.
- **W2d preview error:** inline `role="alert"`: "Không nghe thử được. Thử lại sau."
- **W2e offline:** everything works (all choices are local). The catalog comes from the stored
  copy.

### W3 High-quality voice card (AC1–AC4, AC11 delete)

Component: `HqVoiceCard` (new). It is embedded in W2 and in the Settings `AudioPanel` section
"Giọng chất lượng cao".

Narrow (375) and wide (1280), same layout:
```
+--------------------------------------+
| Giọng đọc chất lượng cao             |
| Tải một lần ~272 MB, nên dùng Wi-Fi. |
| Trong lúc tải vẫn nghe giọng hiện tại.|
| [⤓ Tải ngay]        [Để sau]         |
+--------------------------------------+
```

States (text as in the BR; the numbers are formatted with `formatBytes`, which today is local to `src/ui/settings/SettingsPage.tsx:126` and moves to a shared helper):
- **W3a offer.** Shown when the static gate passes and the device has no "slow" hint.
  - "Để sau" hides the card for this session only.
  - On a metered connection (`onMetered()`, which already exists in `AudioPanel.tsx`), add
    "Bạn đang dùng dữ liệu di động."
- **W3b loading.** "Đang tải… 48% (130 / 272 MB)", then a `role="progressbar"` with
  `aria-valuenow`, then [Huỷ].
  - The progress text is in a polite live region, throttled to one update per 10%.
- **W3c paused or error.** "Tải bị gián đoạn." [↻ Tiếp tục tải] (it resumes).
  - The offline variant reads: "Cần mạng để tải. Giọng hiện tại vẫn dùng được."
  - No space: "Không đủ dung lượng trống (cần ~N MB)."
- **W3d checking.** After the download: "Đang kiểm tra tốc độ máy…" (probe, a few seconds; no
  sound).
- **W3e success.** "Đã sẵn sàng — chuyển giọng từ câu tiếp theo." It turns into the "đã tải
  [Xoá]" row of W2.
- **W3f weak device** (static gate, or the TinyVoca hint before the download, AC4): "Máy này
  chưa đủ mạnh cho giọng chất lượng cao, tiếp tục dùng giọng hiện tại." There is no download
  button.
- **W3g weak after the probe:** the W3f text plus [🗑 Xoá để giải phóng 272 MB] and
  [Thử lại kiểm tra].
- **W3h rollout beta, device not in beta:** the card is not rendered at all.
- **Delete:**
  - Confirm inline (no modal): "Xoá giọng chất lượng cao (272 MB)? Sẽ dùng giọng dự phòng."
    [Xoá] [Không].
  - The confirm button is focused first, as in the existing TinyVoca "Đồng ý tải" pattern.

Focus order: primary button → secondary button. In the loading state: [Huỷ].

### W4 Deployer "Giọng đọc" tab (AC14, AC15) — P2

Components:
- `VoicesTab` (new, `deployer/src/ui/VoicesTab.tsx`).
- A tab added in `deployer/src/app.tsx` (`role="tab"`, id `tab-voices`, label "Giọng đọc",
  placed after "Thống kê").
- Uses the deployer's existing table, select and button styles (`stats-dashboard.md`).

Wide (1280, the owner's main view):
```
+------------------------------------------------------------------------+
| Tải lên | Đã đăng | Thống kê | [Giọng đọc]                              |
| Giọng (25)     Mẫu        Giới     Tuổi     Vai                         |
| Mai Anh        [▶][▶ thoại] [Nữ v] [Già v] [☑ kể chuyện ☑ thoại]        |
| Hải Đăng       [▶][▶ thoại] [Nam v][Trẻ v] [☐ kể chuyện ☑ thoại]        |
| ...                                                                    |
| Thể loại → Người kể chuyện                                              |
| Kinh dị        [Đức Trí v]                                             |
| (mặc định)     [Thiện Minh v]                                          |
| [ ] Phát hành cho mọi người (rollout on; bỏ chọn = chỉ máy thử)        |
| [Xuất bản lên R2]   Lần xuất bản cuối: 11/12 10:20 · 2 lỗi cần sửa     |
+------------------------------------------------------------------------+
```

Narrow (375): each voice becomes a card (name and samples on the first line; gender, age and
role on the second). The genre table stacks label above select.

Details:
- **Samples.** The two ▶ buttons render the narration and the dialogue line with the vendored
  engine. The first use downloads the model from R2 into the owner's browser, behind a
  one-time confirm. Toggle `aria-pressed`, one at a time.
- **Roles** are two checkboxes. If both are unchecked, a validation problem is shown on that
  row.
- **Genre select** lists only voices with role kể chuyện. A voice that loses the narrator role
  while it is mapped shows a row problem.
- **Problems** come from the shared `parseVoiceCatalog` validation, listed above the publish
  button with links to the rows. Publish is disabled while there are problems.

Focus order: tablist → voice rows (samples, gender, age, roles) → genre rows → rollout checkbox
→ publish.

States:
- **W4a loading:** "Đang tải danh sách giọng…"
- **W4b no catalog on R2:** the draft starts from the built-in default, with the note "Chưa có
  danh mục trên R2 — đang dùng mặc định có sẵn."
- **W4c publishing:** the button reads "Đang xuất bản…" and is disabled.
- **W4d published:** "Đã xuất bản ✓ 11/12 10:20".
- **W4e error:** `role="alert"` "Xuất bản lỗi (mã N). [Thử lại]".
- **W4f conflict (412):** "Có bản mới hơn trên R2 — [Tải lại]".
- **W4g not connected:** the same gate as the other admin tabs (`ConnectPanel`).

## Motion

| id | trigger | element | property: from → to | duration | easing | delay / stagger | interrupt | reduced motion | intent |
|---|---|---|---|---|---|---|---|---|---|
| M1 | download progress event (W3b) | progress bar fill (`origin-left`) | `transform: scaleX(p₀) → scaleX(p₁)` | `--dur-base` | `--ease-in-out` | — | the next event retargets from the current value | no transition; the value jumps | BR M1: steady progress while listening |
| M2a | `onEngine` upgrade/fallback (W1) | toast (`src/ui/Toast.tsx`, which has no motion today; this adds it) | `opacity: 0 → 1`, `transform: translateY(8px) → 0`; exit `opacity 1 → 0` | `--dur-base` enter / `--dur-fast` exit | `--ease-out` / `--ease-in` | — | a new toast replaces the old | opacity only, `--dur-fast` | BR M2: switch announced |
| M2b | same | chip highlight ring (an `::after` overlay) | `opacity: 0 → 1`, hold 1200 ms, `1 → 0` | in `--dur-fast`, out `--dur-base` | in `--ease-out`, out `--ease-in` | hold 1200 ms (a timer, not an animation) | the next switch restarts it from the current opacity | no ring; the badge text change carries the meaning | BR M2 |
| M3 | utterance with a speaker starts playing (W1, P3) | speaker line | `opacity: 0 → 1`, `transform: translateY(4px) → 0` | `--dur-fast` | `--ease-out` | — | a new line replaces the text and restarts | opacity only | BR M3: a deliberate change of character |
| M4 | Nghe thử pressed (W2, W4) | preview button icon | `play` → `pause` crossfade (opacity) | `--dur-instant` | `--ease-out` | — | pressing again stops at once | the icon swaps without fading | BR M4: shows which voice is playing |

The pressed state is also carried by `aria-pressed` and the label text ("Đang nghe thử"), so
the motion is never the only signal. Sheet open and close use the existing `AudioSheet`
behaviour.

New motion tokens in this change: none.
