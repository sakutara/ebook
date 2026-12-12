const MB_BYTES = 1048576
const MB_FORMAT: Intl.NumberFormatOptions = { minimumFractionDigits: 1, maximumFractionDigits: 1 }

/** Megabytes with one decimal in the vi-VN format: "8,5". */
export function formatMb(bytes: number): string {
  return (bytes / MB_BYTES).toLocaleString('vi-VN', MB_FORMAT)
}

/** Human size with a unit that fits: "820 KB", "8,5 MB", "35,4 GB". */
export function formatBytes(bytes: number): string {
  if (bytes < MB_BYTES) return `${Math.max(0, Math.round(bytes / 1024)).toLocaleString('vi-VN')} KB`
  if (bytes < 1024 * MB_BYTES) return `${formatMb(bytes)} MB`
  return `${(bytes / (1024 * MB_BYTES)).toLocaleString('vi-VN', MB_FORMAT)} GB`
}
