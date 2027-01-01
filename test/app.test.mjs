// Runs the script of App.vue without a browser: position, polling and index are fakes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as vue from 'vue'
import { parse, compileScript } from 'vue/compiler-sfc'
import * as coarse from '../src/coarse.js'
import * as listing from '../src/listing.js'
import * as kinds from '../src/kinds.js'
import * as freshness from '../src/freshness.js'
import * as i18n from '../src/i18n.js'

const HERE = { coords: { latitude: -0.18, longitude: -78.47 } }
const DENIED = { code: 1 }
const TIMEOUT = { code: 3 }
const ad = (publickey) => ({ publickey, payload: { kind: 'sell', title: publickey }, lat: -0.18, lng: -78.47, distanceMeters: 0, expiresAt: Date.now() + 3600000 })

const globals = {}
const stubs = {
  vue,
  './coarse.js': coarse,
  './listing.js': listing,
  './kinds.js': kinds,
  './freshness.js': freshness,
  './i18n': i18n,
  './services/identity': { initIdentity: async () => ({}), getMyPubkey: () => 'me', getIdentity: async () => ({}), getEncryptionPubkey: async () => 'enc' },
  './services/geo': { getGeo: () => globals.geo },
  './services/proxy': { contactSeller: async () => 'sent', retryPending: async () => {} },
  './services/reputation': { getReputation: async () => null },
  '@dotrino/profile': { createVaultProfileProvider: () => null },
  '@dotrino/nav/vue': { useBackLayer: () => {} }
}

function loadApp () {
  const { descriptor } = parse(readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8'))
  const code = compileScript(descriptor, { id: 'app' }).content
    .replace(/^import\s+['"][^'"]+['"].*$/gm, '')
    .replace(/^import\s+(\{[^}]*\}|\w+)\s+from\s+['"]([^'"]+)['"].*$/gm,
      (_, names, from) => `const ${names.replace(/\s+as\s+/g, ': ')} = stubs[${JSON.stringify(from)}]`)
    .replace('export default', 'return')
  return new Function('stubs', code)(stubs)
}

const flush = async () => { for (let i = 0; i < 20; i++) await new Promise((resolve) => setImmediate(resolve)) }

/** Mounts the app. `queryRadius` plays the index; the returned object plays the browser. */
async function mount (t, queryRadius) {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  const sent = []
  const watches = new Map()
  const browser = { sent, watches }
  globals.geo = { queryRadius: (q) => { sent.push(q); return queryRadius(q) } }
  const saved = ['window', 'navigator'].map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)])
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { addEventListener () {} } })
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      language: 'es',
      geolocation: {
        getCurrentPosition: (ok, fail) => { browser.once = { ok, fail } },
        watchPosition: (ok, fail) => { const id = watches.size + 1; watches.set(id, { ok, fail }); browser.watch = { ok, fail }; return id },
        clearWatch: (id) => { watches.delete(id) }
      }
    }
  })
  const script = loadApp()
  const renderer = vue.createRenderer({ createComment: () => ({}), insert () {}, remove () {}, parentNode: () => null, nextSibling: () => null })
  let state
  const app = renderer.createApp({ setup (props, ctx) { state = script.setup(props, ctx); return () => null } })
  app.mount({})
  t.after(() => {
    app.unmount()
    for (const [k, d] of saved) d ? Object.defineProperty(globalThis, k, d) : delete globalThis[k]
  })
  await flush()
  return { browser, state }
}

const titles = (state) => state.pins.value.map((p) => p.publickey)

test('withdrawing the location permission forgets the position and stops the queries', async (t) => {
  const { browser, state } = await mount(t, async () => ({ pins: [ad('bike')] }))
  browser.watch.ok(HERE)
  await flush()
  assert.deepEqual(titles(state), ['bike'])

  browser.watch.fail(DENIED)
  const before = browser.sent.length
  t.mock.timers.tick(60000)
  await flush()

  assert.equal(browser.sent.length, before, 'nothing else leaves the device')
  assert.equal(state.pos.value, null)
  assert.deepEqual(titles(state), [])
  assert.equal(browser.watches.size, 0, 'the position is no longer watched')
  assert.equal(state.geoErrorKey.value, 'geoDenied')
})

test('a query still in flight when the permission is withdrawn is not painted', async (t) => {
  let answer
  const { browser, state } = await mount(t, () => new Promise((resolve) => { answer = resolve }))
  browser.watch.ok(HERE)
  browser.watch.fail(DENIED)
  answer({ pins: [ad('bike')] })
  await flush()
  assert.deepEqual(titles(state), [])
  assert.equal(state.loading.value, false)
})

test('after retrying with the permission back, the ads return', async (t) => {
  const { browser, state } = await mount(t, async () => ({ pins: [ad('bike')] }))
  browser.watch.ok(HERE)
  browser.watch.fail(DENIED)
  state.startLocate()
  browser.watch.ok(HERE)
  await flush()
  assert.deepEqual(titles(state), ['bike'])
  assert.equal(browser.watches.size, 1)
})

test('a late timeout does not bring the location error back once there is a position', async (t) => {
  const { browser, state } = await mount(t, async () => ({ pins: [] }))
  browser.watch.ok(HERE)
  browser.once.fail(TIMEOUT)
  assert.equal(state.geoErrorKey.value, '')
})

test('without a position, a timeout is still reported', async (t) => {
  const { browser, state } = await mount(t, async () => ({ pins: [] }))
  browser.once.fail(TIMEOUT)
  assert.equal(state.geoErrorKey.value, 'geoFail')
})

for (const [name, change] of [
  ['type', (state) => { state.filter.value = 'free' }],
  ['tag', (state) => { state.searchTags.value = 'books' }]
]) {
  test(`changing the ${name} filter drops the previous ads, even if the new query fails`, async (t) => {
    let down = false
    const { browser, state } = await mount(t, async () => {
      if (down) throw new Error('index down')
      return { pins: [ad('bike')] }
    })
    t.mock.method(console, 'warn', () => {})
    browser.watch.ok(HERE)
    await flush()
    assert.deepEqual(titles(state), ['bike'])

    down = true
    change(state)
    await flush()
    assert.deepEqual(titles(state), [], 'not contactable while the new query is on its way')
    t.mock.timers.tick(400)
    await flush()
    assert.deepEqual(titles(state), [])
    assert.equal(state.netErrorKey.value, 'loadPins')
  })
}

test('answers slower than the 15 s poll still paint the list', async (t) => {
  const answers = []
  const { browser, state } = await mount(t, () => new Promise((resolve) => { answers.push(resolve) }))
  browser.watch.ok(HERE)
  t.mock.timers.tick(15000)
  assert.equal(answers.length, 2)
  answers[0]({ pins: [ad('bike')] })
  await flush()
  assert.deepEqual(titles(state), ['bike'])
})
