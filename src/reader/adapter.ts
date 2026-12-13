import type { RelocateInfo } from '../progress/anchor'

/** Reader engine boundary. Type-only: foliate-js implements it later. */
export interface ReaderAdapter {
  open(file: File): Promise<void>
  sections(): { href: string }[]
  toc(): { label: string; href: string; subitems?: { label: string; href: string }[] }[]
  /** Resolves false when the target could not be resolved. */
  goTo(target: string | { index: number; anchor: number }): Promise<boolean>
  goToFraction(f: number): Promise<void>
  textAt(cfi: string): Promise<string | null>
  /**
   * Returns a CFI for the occurrence of the first key that has any match in section index,
   * choosing the occurrence nearest nearFraction (0..1 through the section), or null.
   */
  findInSection(index: number, keys: string[], nearFraction: number): Promise<string | null>
  next(): Promise<void>
  prev(): Promise<void>
  setPrefs(css: string): void
  onRelocate(cb: (info: RelocateInfo & { tocLabel?: string; tocHref?: string; byUser?: boolean; page?: number; pages?: number }) => void): () => void
  /** Detached document of a section, for reading its text. Null when it cannot be read aloud. */
  sectionDocument(index: number): Promise<Document | null>
  /** Reads embedded `voice_glossary.json` from the EPUB archive, if present. */
  readVoiceGlossary?(): Promise<string | null>
  /** The section on screen: its document and the range of the visible page. */
  visible(): { index: number; doc: Document; range: Range | null } | null
  /** Shows the page holding a range, picked from the section's rendered document. */
  goToRange(index: number, pick: (doc: Document) => Range | number): Promise<void>
  destroy(): void
}
