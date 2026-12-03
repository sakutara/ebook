/**
 * Release notes shown in the "Có gì mới" popup (Settings → info button, and once after each update).
 *
 * Version rule (package.json `version` is the single source, injected as __APP_VERSION__):
 *   MAJOR.minor.patch → 1.x.x big change · x.1.x new feature · x.x.1 bug fix.
 * To release: bump package.json and put a new entry FIRST here (newest first), a few short lines.
 */
export interface ReleaseNote {
  version: string
  items: string[]
}

export const CHANGELOG: ReleaseNote[] = [
  {
    version: '1.0.0',
    items: [
      'Nút làm mới gọn hơn, giờ cập nhật lần cuối hiện ngay dưới nút.',
      'Cửa sổ truyện chỉ hiện biểu tượng, sắp xếp gọn hơn.',
      'Khi ẩn menu lúc đọc, vẫn thấy số trang trong chương và % cả truyện.',
      'Thêm mục "Có gì mới" trong Cài đặt, tự hiện một lần sau mỗi lần cập nhật.',
    ],
  },
]

export const APP_VERSION: string = __APP_VERSION__

const SEEN_KEY = 'whatsNewSeen'

/** Notes for the running version (falls back to the newest entry). */
export function currentNotes(): ReleaseNote {
  return CHANGELOG.find((r) => r.version === APP_VERSION) ?? CHANGELOG[0]
}

export function hasUnseenNotes(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) !== APP_VERSION
  } catch {
    return false
  }
}

export function markNotesSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, APP_VERSION)
  } catch {
    /* storage unavailable: the popup may show again, harmless */
  }
}
