/** Error shown wherever a book would be read or downloaded inside Facebook's browser. */
export function FacebookNotice({ class: cls = '' }: { class?: string }) {
  return (
    <div role="alert" class={`rounded-xl border border-line bg-surface-2 px-3 py-2 text-fluid-sm text-ink ${cls}`}>
      <p class="font-semibold">Facebook không hỗ trợ đọc và tải truyện. Vui lòng mở trong trình duyệt.</p>
      <p class="mt-1 text-ink-muted">Bấm nút ⋯ ở góc màn hình rồi chọn mở bằng trình duyệt.</p>
    </div>
  )
}
