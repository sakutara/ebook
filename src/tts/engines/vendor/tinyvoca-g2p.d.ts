export interface Utt {
  phonemeIds: number[]
  toneIds: number[]
  sylPos: number[]
  normalizedText: string
}
declare const api: {
  normalizeText(text: string): string
  phonemize(text: string): Utt
  setEnglishLexicon(text: string): void
  stressFeatures(utt: Utt, amount?: number): number[]
}
export default api
