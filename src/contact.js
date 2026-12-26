// ESCRIBIRLE A QUIEN PUBLICÓ UN ANUNCIO, y que le llegue a su Messenger. Nada de protocolo propio:
// son los amigos del ecosistema (`@dotrino/profile/friends`) y los mensajes que el messenger ya
// entiende (dotrino-messenger, threadsStore.js «WIRE PROTOCOL»):
//
//   CONTACT_REQUEST { nickname, v, card? }      a su bandeja de solicitudes
//   DM              { text, ts, mid, ctx }      a su chat, SOLO si ya son contactos
//
// El messenger descarta el DM de un desconocido. Así que a quien todavía no aceptó le va la
// solicitud, y el mensaje se guarda aquí y se reenvía mientras Trueque esté abierto, hasta 24 h
// (lo que vive la solicitud en su bandeja). El `mid` es siempre el mismo: si llega dos veces,
// el otro lado se queda con uno.
//
// Todo va sellado (CONVENCIONES §4.1), con la llave de cifrado que el vendedor firmó en su pin.
import { createFriends, createRequestInbox, memoryStorage, sanitizeNickname } from '@dotrino/profile/friends'

/** La app a la que va: el proxio entrega y timbra solo ahí. */
export const MESSENGER = 'messenger'
/** Cuánto espera un mensaje a que acepten la solicitud. */
export const PENDING_MS = 24 * 60 * 60 * 1000

/** @typedef {{ id: string, to: string, title: string, text: string, ts: number }} PendingMessage */
/** @typedef {{ list (): Promise<PendingMessage[]>, add (m: PendingMessage): Promise<unknown>, remove (id: string): Promise<unknown> }} PendingBox */
/** @typedef {{ pubkey: string, encPub?: string, title: string }} Seller */
/**
 * @typedef {object} SellerContact
 * @property {(seller: Seller, text: string) => Promise<'sent' | 'requested'>} send
 * @property {() => Promise<void>} retry  reenvía lo que espera a que acepten la solicitud
 */

/**
 * @param {object} o
 * @param {import('@dotrino/profile/friends').FriendsIdentity & { me?: { publickey?: string, nickname?: string } | null }} o.identity
 * @param {Pick<import('@dotrino/proxy-client').WebSocketProxyClient, 'sendSealed'>} o.client  ya identificado, con `requireSealed`
 * @param {unknown} o.version   lo que esta app anuncia de sí (§14)
 * @param {PendingBox} o.pending
 * @param {() => number} [o.now]
 * @returns {SellerContact}
 */
export function createSellerContact ({ identity, client, version, pending, now = Date.now }) {
  // La llave de cifrado del vendedor viene FIRMADA en su pin: se usa esa mientras no se
  // conozcan sus aparatos por su tarjeta.
  /** @type {Map<string, string>} */
  const encPubs = new Map()
  const friends = createFriends({
    identity,
    client: /** @type {import('@dotrino/proxy-client').WebSocketProxyClient} */ (/** @type {unknown} */ ({
      /** @param {string} to @param {unknown} payload @param {{ peerEncPub?: string, quiet?: boolean }} [opts] */
      sendSealed: (to, payload, opts = {}) => client.sendSealed(to, payload, {
        ...opts, app: MESSENGER, peerEncPub: opts.peerEncPub || encPubs.get(to)
      })
    })),
    nickname: () => identity.me?.nickname || '',
    version,
    inbox: createRequestInbox({ key: 'trueque', storage: memoryStorage() })
  })
  const { book } = friends

  /** ¿Aceptó? Su tarjeta entra en la libreta cuando mi Messenger recibe el «aceptado». @param {string} pubkey */
  const accepted = (pubkey) => { const c = book.findBySender(pubkey); return !!c && !!book.cardOf(c.publickey) }

  /** @param {PendingMessage} m @param {boolean} quiet */
  const deliver = (m, quiet) => friends.send(book.findBySender(m.to)?.publickey || m.to, {
    type: 'DM', text: m.text, ts: m.ts, mid: m.id, ctx: { title: m.title ? `Trueque: ${m.title}` : 'Trueque' }
  }, { quiet })

  return {
    /**
     * @param {Seller} seller
     * @param {string} text
     * @returns {Promise<'sent' | 'requested'>} `requested`: le va una solicitud, y el mensaje cuando acepte
     */
    async send ({ pubkey, encPub, title }, text) {
      if (!encPub) throw Object.assign(new Error('the listing carries no encryption key: nothing can be sealed'), { code: 'unsealed' })
      encPubs.set(pubkey, encPub)
      /** @type {PendingMessage} */
      const m = { id: crypto.randomUUID(), to: pubkey, title, text, ts: now() }
      await book.refresh()
      if (accepted(pubkey)) { await deliver(m, false); return 'sent' }
      const known = book.findBySender(pubkey)
      await friends.request({ pubkey: known?.publickey || pubkey })
      // En MI libreta desde ya: sin esto, mi Messenger ignora su «aceptado» y lo que me conteste.
      if (!known) await book.add({ pubkey, nickname: sanitizeNickname(title ? `Trueque: ${title}` : 'Trueque'), encryptionPubkey: encPub })
      await pending.add(m)
      // Por si ya me tenía de contacto y aquí no se sabe. Sin timbre: ya sonó la solicitud.
      await deliver(m, true)
      return 'requested'
    },

    /** Reenvía lo que espera a que acepten. Uno que falla no para a los demás. */
    async retry () {
      const all = await pending.list()
      if (!all.length) return
      await book.refresh()
      for (const m of all) {
        // Vencido, o el usuario quitó a esa persona de sus contactos: ya no se manda.
        if (now() - m.ts >= PENDING_MS || !book.findBySender(m.to)) { await pending.remove(m.id); continue }
        try {
          const ok = accepted(m.to)
          await deliver(m, !ok)
          if (ok) await pending.remove(m.id)
        } catch (e) { console.warn('[trueque] pending message not sent, will retry:', e) }
      }
    }
  }
}
