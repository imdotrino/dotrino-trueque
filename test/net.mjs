// La red de mentira de las pruebas del contacto: identidades y sellado DE VERDAD (los pilares), y en
// medio solo un buzón. Lo que llega a la otra punta es el sobre pasado por JSON, como por el cable.

// Las pruebas no hablan con la identidad de la máquina.
process.env.DOTRINO_IDENTITY_SOCKET = '/nonexistent'

import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Identity } from '@dotrino/identity/node'
import { identitySealing } from '@dotrino/proxy-client'

/** @param {import('node:test').TestContext} t @param {string} nickname */
export async function person (t, nickname) {
  const dir = mkdtempSync(join(tmpdir(), 'trueque-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const identity = await Identity.connect({ dir })
  await identity.setMyNickname(nickname)
  return { identity, pub: identity.me.publickey, encPub: await identity.getEncryptionPubkey() }
}

export function network () {
  const announced = new Map()
  const wire = []
  return {
    wire,
    /** La conexión de una app: manda sellado con la marca `mark`, como `requireSealed`. */
    client (who, mark) {
      announced.set(who.pub, who.encPub)
      const sealing = identitySealing(who.identity, { app: mark })
      return {
        isConnected: true,
        requestPairingCode: async () => null,
        pubkeyOfToken: () => null,
        whoIs: async () => null,
        encPubOf: async (pk) => announced.get(pk) || null,
        async sendSealed (to, msg, opts = {}) {
          const env = await sealing.seal(msg, opts.peerEncPub || announced.get(to), { publickey: to })
          wire.push({ to, from: who.pub, app: opts.app, quiet: !!opts.quiet, env: JSON.stringify(env) })
        }
      }
    },
    /** Lo que hay para `who` desde la última vez, ABIERTO como lo abre su app: con SU marca. */
    async collect (who, app) {
      const sealing = identitySealing(who.identity, { app })
      const mine = wire.filter((m) => m.to === who.pub && !m.taken && (m.app === undefined || m.app === app))
      const out = []
      for (const m of mine) {
        m.taken = true
        const env = JSON.parse(m.env)
        if (!sealing.isSealed(env)) continue // otra marca: el pilar no se lo da a la app
        out.push({ payload: await sealing.open(env), quiet: m.quiet, meta: { sealed: true, fromPubkey: m.from, senderEncPub: sealing.senderOf(env) } })
      }
      return out
    }
  }
}

/** La caja de pendientes, en memoria. */
export function memoryPending () {
  const all = new Map()
  return { list: async () => [...all.values()], add: async (m) => { all.set(m.id, m) }, remove: async (id) => { all.delete(id) } }
}
