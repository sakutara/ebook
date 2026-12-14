/**
 * Release notes shown in the "Có gì mới" popup (Settings → info button, and once after each update).
 *
 * Version rule (package.json `version` is the single source, injected as __APP_VERSION__):
 *   MAJOR.minor.patch → 1.x.x big change · x.1.x new feature · x.x.1 bug fix.
 * To release: bump package.json and put a new entry FIRST here (newest first), a few short lines.
 * Only x.1.0-level releases (minor or major bump, patch = 0) are shown; x.x.1 bug-fix releases never
 * appear and never trigger the popup, so they need no entry.
 */
export interface ReleaseNote {
  version: string
  items: string[]
}

export const CHANGELOG: ReleaseNote[] = [
  {
    version: '1.6.0',
    items: [
      'Chia sẻ danh sách truyện đang lọc (tác giả, thể loại, nguồn, từ khoá): bấm "Chia sẻ" dưới ô tìm kiếm.',
    ],
  },
  {
    version: '1.5.0',
    items: [
      'Giọng chất lượng cao nhẹ máy hơn: gộp các câu ngắn khi đọc và không đọc trước quá nhiều.',
      'Tạm dừng lâu thì giọng chất lượng cao được giải phóng khỏi bộ nhớ, nghe tiếp sẽ tự nạp lại.',
      'Khi máy nóng và đọc chậm lại, tự chuyển sang giọng thường để không bị ngắt quãng.',
      'Thêm tùy chọn "Tiết kiệm pin": người dẫn chuyện dùng giọng thường, chỉ lời thoại dùng giọng chất lượng cao.',
    ],
  },
  {
    version: '1.4.1',
    items: [
      'Thêm cài đặt giọng lời thoại mặc định theo 4 nhóm nhân vật (Nam trẻ, Nữ trẻ, Nam già, Nữ già).',
      'Thêm nút mở nhanh cài đặt giọng đọc cho truyện này ngay trong bảng Nghe truyện.',
    ],
  },
  {
    version: '1.4.0',
    items: [
      'Tự động gán giọng nam/nữ theo từng nhân vật từ truyện EPUB.',
      'Cho phép chọn và nghe thử giọng từng nhân vật, lưu riêng theo truyện.',
      'Hiển thị tên nhân vật đang nói khi nghe.',
    ],
  },
  {
    version: '1.3.0',
    items: [
      'Trang sách tự theo giọng đọc khi bạn nghe, kể cả khi quay lại trang đang đọc.',
      'Thêm giọng đọc chất lượng cao (beta, tùy chọn): tải về một lần, sau đó nghe được cả khi không có mạng.',
      'Mỗi truyện có thể chọn một người đọc riêng trong danh sách giọng đọc.',
      'Đổi giọng đọc hoặc tốc độ sẽ có hiệu lực từ câu tiếp theo, không đọc lại câu đang đọc.',
    ],
  },
  {
    version: '1.2.1',
    items: [
      'Trang sách theo giọng đọc tốt hơn: chạm vào trang không còn làm dừng giọng đọc.',
      'Trang tự chuyển ngay giữa câu dài khi giọng đọc đang đọc tới cuối trang.',
      'Khi bạn quay lại trang đang được đọc, trang sẽ tự theo giọng đọc trở lại.',
    ],
  },
  {
    version: '1.2.0',
    items: ['Yêu cầu truyện: có thể để lại email (không bắt buộc) để được thông báo khi hoàn tất.'],
  },
  {
    version: '1.1.0',
    items: [
      'Chuẩn hoá 23 thể loại truyện và thêm bộ lọc theo Quốc Gia.',
      'Thu gọn các mục bộ lọc mặc định, luôn hiện ô tìm kiếm nhanh.',
      'Sửa banner ủng hộ tách biệt, không che phần thể loại.',
    ],
  },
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

/** "MAJOR.minor" of a version: patch bumps share it, so they are not a visible release. */
function releaseLevel(version: string): string {
  return version.split('.').slice(0, 2).join('.')
}

/** Releases worth showing: minor or major bumps only (patch 0). */
export function visibleReleases(): ReleaseNote[] {
  return CHANGELOG.filter((r) => r.version.split('.')[2] === '0')
}

/** Notes for the running release level (falls back to the newest visible entry). */
export function currentNotes(): ReleaseNote {
  const shown = visibleReleases()
  return shown.find((r) => releaseLevel(r.version) === releaseLevel(APP_VERSION)) ?? shown[0]
}

export function hasUnseenNotes(): boolean {
  try {
    const seen = localStorage.getItem(SEEN_KEY)
    return seen === null || releaseLevel(seen) !== releaseLevel(APP_VERSION)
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
