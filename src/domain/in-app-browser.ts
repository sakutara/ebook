/**
 * True inside the browser built into the Facebook or Messenger app, where reading and downloading
 * books do not work. Those apps tag the user agent with FBAN/, FBAV/ or FB_IAB/.
 */
export function isFacebookBrowser(userAgent: string = navigator.userAgent): boolean {
  return /\b(?:FBAN|FBAV|FB_IAB)\//.test(userAgent)
}
