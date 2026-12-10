import { resolveBank } from './donate/banks'
import { cleanNote } from './donate/vietqr'

export interface R2Config {
  /** Worker base url, no trailing slash. */
  baseUrl: string
}

/**
 * Reads the R2 (Cloudflare Worker) base url from Vite env vars.
 * Accepts http(s) only. Returns null when empty, unparseable, or another scheme.
 */
export function getR2Config(
  env: Record<string, string | undefined> = import.meta.env,
): R2Config | null {
  const raw = (env.VITE_R2_BASE_URL ?? '').trim()
  if (raw === '') return null
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return null
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
  return { baseUrl: raw.replace(/\/+$/, '') }
}

export interface DonateConfig {
  bin: string
  bankName: string
  accountNo: string
  accountName: string
  note: string
}

/**
 * Reads the donate configuration from Vite env vars.
 * null when bank/accountNo/accountName is empty or bank is unknown.
 * accountNo is reduced to digits only (spaces and dots stripped).
 */
export function getDonateConfig(
  env: Record<string, string | undefined> = import.meta.env,
): DonateConfig | null {
  const bank = resolveBank(env.VITE_DONATE_BANK ?? '')
  const accountNo = (env.VITE_DONATE_ACCOUNT_NO ?? '').replace(/\D/g, '')
  const accountName = (env.VITE_DONATE_ACCOUNT_NAME ?? '').trim()
  if (bank === null || accountNo === '' || accountName === '') return null
  return {
    bin: bank.bin,
    bankName: bank.name,
    accountNo,
    accountName,
    note: cleanNote(env.VITE_DONATE_NOTE),
  }
}

export interface RequestFormConfig {
  formId: string
  entryTitle: string
  entryAuthor: string
  entryKey?: string
  entryOriginalTitle?: string
  entryLanguage?: string
  entryEmail?: string
}

/** Accepts an entry id written as '123' or 'entry.123'; returns the bare id. */
function entryId(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/^entry\./, '')
}

/**
 * Reads the Google Form configuration from Vite env vars.
 * null when formId or entryTitle is empty. entryAuthor may be ''.
 * entryKey is undefined when empty.
 */
export function getRequestFormConfig(
  env: Record<string, string | undefined> = import.meta.env,
): RequestFormConfig | null {
  const formId = (env.VITE_REQUEST_FORM_ID ?? '').trim()
  const entryTitle = entryId(env.VITE_REQUEST_ENTRY_TITLE)
  if (formId === '' || entryTitle === '') return null
  const entryKey = entryId(env.VITE_REQUEST_ENTRY_KEY)
  const entryOriginalTitle = entryId(env.VITE_REQUEST_ENTRY_ORIGINAL_TITLE)
  const entryLanguage = entryId(env.VITE_REQUEST_ENTRY_LANGUAGE)
  const entryEmail = entryId(env.VITE_REQUEST_ENTRY_EMAIL)
  return {
    formId,
    entryTitle,
    entryAuthor: entryId(env.VITE_REQUEST_ENTRY_AUTHOR),
    entryKey: entryKey === '' ? undefined : entryKey,
    entryOriginalTitle: entryOriginalTitle === '' ? undefined : entryOriginalTitle,
    entryLanguage: entryLanguage === '' ? undefined : entryLanguage,
    entryEmail: entryEmail === '' ? undefined : entryEmail,
  }
}

export interface ReportFormConfig {
  formId: string
  entryBook: string
  entryChapter: string
  entryContent?: string
}

/**
 * Reads the error-report Google Form configuration from Vite env vars.
 * null unless formId, book entry and chapter entry are set. entryContent is
 * undefined when empty. Entry ids may be written as '123' or 'entry.123'.
 */
export function getReportFormConfig(
  env: Record<string, string | undefined> = import.meta.env,
): ReportFormConfig | null {
  const formId = (env.VITE_REPORT_FORM_ID ?? '').trim()
  const entryBook = entryId(env.VITE_REPORT_ENTRY_BOOK)
  const entryChapter = entryId(env.VITE_REPORT_ENTRY_CHAPTER)
  if (formId === '' || entryBook === '' || entryChapter === '') return null
  const entryContent = entryId(env.VITE_REPORT_ENTRY_CONTENT)
  return {
    formId,
    entryBook,
    entryChapter,
    entryContent: entryContent === '' ? undefined : entryContent,
  }
}
