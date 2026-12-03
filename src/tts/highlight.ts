/** Marks the sentence being read with the CSS Custom Highlight API, which leaves the DOM alone. */
interface HighlightWindow {
  Highlight?: new (...ranges: Range[]) => unknown
  CSS?: { highlights?: Map<string, unknown> }
}

export function setHighlight(doc: Document, range: Range | null): void {
  const win = doc.defaultView as unknown as HighlightWindow | null
  const registry = win?.CSS?.highlights
  if (!win?.Highlight || !registry) return
  if (range) registry.set('tts', new win.Highlight(range))
  else registry.delete('tts')
}
