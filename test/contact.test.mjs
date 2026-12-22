// EL MENSAJE AL VENDEDOR LLEGA A SU MESSENGER. El fallo era que no lo recibía nadie, así que aquí
// quien recibe es el CÓDIGO DEL MESSENGER (sus stores y su montaje de amigos, de la carpeta hermana
// `dotrino-messenger`), con identidades y sellado de verdad. Solo la red es de mentira (net.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createFriends, createRequestInbox, memoryStorage } from '@dotrino/profile/friends'
import { createSellerContact, MESSENGER, PENDING_MS } from '../src/contact.js'
import { person, network, memoryPending } from './net.mjs'

const V = { product: 'trueque', version: '0.0.0', protocol: 2, speaks: [2] }
const MSG_DIR = fileURLToPath(new URL('../../dotrino-messenger/', import.meta.url))
const skip = existsSync(join(MSG_DIR, 'node_modules')) ? false : 'dotrino-messenger is not next to this repo (or has no node_modules)'

/** Trueque, y el Messenger del comprador: otra app con la MISMA identidad y libreta. */
async function setup (t) {
  const net = network()
  const seller = await person(t, 'Vera')
  const buyer = await person(t, 'Beto')
  const pending = memoryPending()
  let clock = Date.now()
  const trueque = createSellerContact({ identity: buyer.identity, client: net.client(buyer, MESSENGER), version: V, pending, now: () => clock })
  const buyerMessenger = createFriends({
    identity: buyer.identity, client: net.client(buyer, MESSENGER), nickname: () => 'Beto',
    inbox: createRequestInbox({ key: 'b', storage: memoryStorage() })
  })
  await buyerMessenger.book.refresh()
  const listing = { pubkey: seller.pub, encPub: seller.encPub, title: 'Bici' }
  return { net, seller, buyer, pending, trueque, buyerMessenger, listing, later: (ms) => { clock += ms } }
}

/** El messenger de `who`, compilado de su código: solo se cambian la red, el almacén y los avisos. */
async function messengerOf (t, who, net) {
  const { build } = createRequire(join(MSG_DIR, 'package.json'))('esbuild')
  const dir = mkdtempSync(join(tmpdir(), 'trueque-messenger-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const stubs = {
    './connectionStore': 'export const useConnectionStore = () => ({ wsProxyClient: globalThis.__rx.client })',
    './identity': 'export const getIdentity = async () => globalThis.__rx.identity',
    '../services/identity': 'export const getIdentity = async () => globalThis.__rx.identity',
    '../services/store': 'export const getStore = async () => null; export const onVaultChanged = () => {}',
    '../services/reputation': 'export const getReputation = async () => null',
    '../services/notifications': 'export const shouldNotifyKind = () => true'
  }
  const outfile = join(dir, 'messenger.mjs')
  await build({
    stdin: {
      resolveDir: join(MSG_DIR, 'src'),
      contents: `
        import { createPinia, setActivePinia } from 'pinia'
        import { useThreadsStore } from './stores/threadsStore'
        import { useContactsStore } from './stores/contactsStore'
        import { useRequestsStore } from './stores/requestsStore'
        import { getFriends } from './services/friends'
        setActivePinia(createPinia())
        export const threads = useThreadsStore(), contacts = useContactsStore(), requests = useRequestsStore(), friends = getFriends()`
    },
    outfile, bundle: true, format: 'esm', platform: 'node', logLevel: 'error',
    define: { __APP_VERSION__: '"0.0.0"', 'process.env.NODE_ENV': '"production"' },
    loader: { '.png': 'dataurl' },
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    plugins: [{
      name: 'only-the-edges',
      setup (b) {
        b.onResolve({ filter: /^\.\.?\// }, (a) => a.path in stubs && a.importer.startsWith(join(MSG_DIR, 'src')) ? { path: a.path, namespace: 'stub' } : null)
        b.onLoad({ filter: /.*/, namespace: 'stub' }, (a) => ({ contents: stubs[a.path] }))
        b.onResolve({ filter: /^@dotrino\/proxy-client$/ }, (a) => a.namespace === 'transport' ? null : { path: a.path, namespace: 'transport' })
        b.onLoad({ filter: /.*/, namespace: 'transport' }, () => ({
          resolveDir: MSG_DIR,
          contents: "export * from '@dotrino/proxy-client'; export const getWebSocketProxyClient = () => globalThis.__rx.client"
        }))
      }
    }]
  })
  globalThis.__rx = { identity: who.identity, client: net.client(who, MESSENGER) }
  const kept = new Map()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, String(v)) }, removeItem: (k) => { kept.delete(k) } }
  })
  const m = await import(pathToFileURL(outfile).href)
  await m.contacts.refresh()
  return {
    ...m,
    async sync () { for (const x of await net.collect(who, MESSENGER)) await m.threads.handleIncoming(null, x.payload, { ...x.meta, queued: true }) },
    chat: () => Object.values(m.threads.threads).flat().filter((e) => e.dir === 'in')
  }
}

test('un desconocido: le llega la solicitud, y el mensaje cuando la acepta, una sola vez', { skip }, async (t) => {
  const { net, seller, buyer, pending, trueque, buyerMessenger, listing } = await setup(t)
  const vera = await messengerOf(t, seller, net)

  assert.equal(await trueque.send(listing, '¿Sigue disponible?'), 'requested')
  // Nada legible en el cable, y todo dirigido al messenger.
  for (const m of net.wire) {
    assert.equal(m.app, MESSENGER)
    for (const plain of ['disponible', 'Bici', 'CONTACT_REQUEST', 'DM"']) assert.ok(!m.env.includes(plain), plain)
  }
  await vera.sync()
  assert.deepEqual(vera.requests.incoming.map((r) => [r.pubkey, r.nickname]), [[buyer.pub, 'Beto']])
  assert.equal(vera.chat().length, 0, 'a stranger writes nothing in the chat')

  await trueque.retry()
  await vera.sync()
  assert.equal(vera.chat().length, 0, 'still not accepted')

  await vera.friends.accept(buyer.pub)
  // El «aceptado» lo recibe el MESSENGER del comprador, y lo cuenta: Trueque dejó al vendedor en la libreta.
  const back = await net.collect(buyer, MESSENGER)
  assert.deepEqual(back.map((x) => x.payload.type), ['CONTACT_ACCEPT'])
  assert.equal((await buyerMessenger.receive(null, back[0].payload, back[0].meta)).handled, true)

  await trueque.retry(); await trueque.retry()
  await vera.sync()
  assert.deepEqual(vera.chat().map((e) => [e.text, e.from]), [['¿Sigue disponible?', 'Trueque: Bici']])
  assert.equal(vera.threads.lastIncomingDM?.text, '¿Sigue disponible?')

  // Y ya siendo contactos, el siguiente entra directo.
  assert.equal((await pending.list()).length, 0)
  assert.equal(await trueque.send(listing, 'Voy hoy'), 'sent')
  await vera.sync()
  assert.deepEqual(vera.chat().map((e) => e.text), ['¿Sigue disponible?', 'Voy hoy'])
  assert.equal((await pending.list()).length, 0)
})

test('la marca del sobre es la que abre el messenger', { skip }, () => {
  const src = readFileSync(join(MSG_DIR, 'src/stores/connectionStore.js'), 'utf8')
  assert.equal(src.match(/identitySealing\(id, \{ app: '([^']+)' \}\)/)?.[1], MESSENGER)
  const mine = readFileSync(new URL('../src/services/proxy.js', import.meta.url), 'utf8')
  assert.match(mine, /identitySealing\(identity, \{ app: MESSENGER \}\)/)
  assert.match(mine, /requireSealed: true/)
})

test('un anuncio sin llave de cifrado: no sale nada, y se dice por qué', async (t) => {
  const { net, seller, trueque } = await setup(t)
  await assert.rejects(trueque.send({ pubkey: seller.pub, title: 'Bici' }, 'hola'), { code: 'unsealed' })
  assert.equal(net.wire.length, 0)
})

test('lo pendiente se deja de mandar a las 24 h, o si quitas a esa persona', async (t) => {
  const { net, seller, buyer, pending, trueque, listing, later } = await setup(t)
  await trueque.send(listing, 'uno')
  assert.equal((await pending.list()).length, 1)
  later(PENDING_MS)
  let sent = net.wire.length
  await trueque.retry()
  assert.equal(net.wire.length, sent)
  assert.equal((await pending.list()).length, 0)

  await trueque.send(listing, 'dos')
  await buyer.identity.removeContact(seller.pub)
  sent = net.wire.length
  await trueque.retry()
  assert.equal(net.wire.length, sent)
  assert.equal((await pending.list()).length, 0)
})
