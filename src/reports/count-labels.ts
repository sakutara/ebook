/**
 * The one place that decides how a chapter number is written in the report form.
 * Owner's answer on the "Chương n" wording pending: change this function and its test only.
 */
export function countLabel(n: number): string {
  return `Chương ${n}`
}
