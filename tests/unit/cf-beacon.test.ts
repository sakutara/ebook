import { describe, expect, it } from 'vitest'
import { loadConfigFromFile, type Plugin, type UserConfig } from 'vite'

const PLUGIN_NAME = 'cf-web-analytics-beacon'
const HTML = '<!doctype html><html><head><title>x</title></head><body><div id="app"></div></body></html>'

type HtmlHook = (html: string) => string
type ConfigResolvedHook = (config: { env: Record<string, string> }) => void

// Loaded the way Vite loads a config file (bundled, import.meta.url resolved), not by a plain import.
async function loadReaderConfig(): Promise<UserConfig> {
  const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, 'vite.config.ts', process.cwd())
  if (!loaded) throw new Error('vite.config.ts not found')
  return loaded.config
}

async function beaconPlugin(): Promise<Plugin> {
  const readerConfig = await loadReaderConfig()
  const plugins = ((readerConfig.plugins ?? []) as unknown[]).flat(Infinity) as Plugin[]
  const found = plugins.find((p) => p.name === PLUGIN_NAME)
  if (!found) throw new Error(`plugin ${PLUGIN_NAME} is not registered in vite.config.ts`)
  return found
}

// Runs the plugin the way Vite does: configResolved with the resolved env, then transformIndexHtml.
async function render(env: Record<string, string>, html = HTML): Promise<string> {
  const plugin = await beaconPlugin()
  const resolved = plugin.configResolved as unknown as ConfigResolvedHook
  resolved.call(plugin, { env })
  const hook = plugin.transformIndexHtml as unknown as HtmlHook | { handler: HtmlHook }
  const handler = typeof hook === 'function' ? hook : hook.handler
  return handler.call(plugin, html)
}

const SCRIPT =
  '<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon=\'{"token":"abc123XYZ"}\'></script>'

describe('site-analytics.cfwa.token', () => {
  it('site-analytics.cfwa.token: appends one deferred beacon script with the token before </body>', async () => {
    const out = await render({ VITE_CF_BEACON_TOKEN: 'abc123XYZ' })
    expect(out.split(SCRIPT).length - 1).toBe(1)
    expect(out).toContain(`${SCRIPT}</body>`)
    expect(out.split('beacon.min.js').length - 1).toBe(1)
  })

  it('site-analytics.cfwa.token: appends at the end when the page has no </body>', async () => {
    const out = await render({ VITE_CF_BEACON_TOKEN: 'abc123XYZ' }, '<div id="app"></div>')
    expect(out.endsWith(SCRIPT)).toBe(true)
  })

  it('site-analytics.cfwa.token.invalid: a token outside [A-Za-z0-9] is ignored, no script', async () => {
    const out = await render({ VITE_CF_BEACON_TOKEN: 'abc"></script><x>' })
    expect(out).toBe(HTML)
    expect(out).not.toContain('beacon.min.js')
  })
})

describe('site-analytics.cfwa.absent', () => {
  it('site-analytics.cfwa.absent: no script when the variable is unset', async () => {
    expect(await render({})).toBe(HTML)
  })

  it('site-analytics.cfwa.absent: no script when the variable is empty', async () => {
    expect(await render({ VITE_CF_BEACON_TOKEN: '' })).toBe(HTML)
  })

  it('site-analytics.cfwa.absent: the deployer build never gets the beacon plugin', async () => {
    // Positive control: the reader build does carry the plugin, so the absence below is not vacuous.
    const reader = await loadReaderConfig()
    const readerNames = ((reader.plugins ?? []) as unknown[]).flat(Infinity).map((p) => (p as { name?: string })?.name)
    expect(readerNames).toContain(PLUGIN_NAME)

    const loaded = await loadConfigFromFile({ command: 'build', mode: 'production' }, 'vite.deployer.config.ts', process.cwd())
    const names = ((loaded?.config.plugins ?? []) as unknown[]).flat(Infinity).map((p) => (p as { name?: string })?.name)
    expect(names).not.toContain(PLUGIN_NAME)
  })
})
