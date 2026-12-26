// La conexión de Trueque al transporte del ecosistema, solo para ESCRIBIR a un vendedor: la
// conversación sigue en Messenger (qué se manda y por qué, en ../contact.js). El índice geo es
// solo descubrimiento.
//
// Va sellado porque el proxio NO cifra (CONVENCIONES §4.1). Tres cosas hacen que el messenger lo
// reciba, y las tres faltaban:
//   · la MARCA del sobre es `messenger`: el suyo descarta lo que trae otra marca;
//   · se identifica con la llave de ESTE aparato y su papel, como el messenger. Con el `profileId`
//     el proxio rechazaba la firma en una cuenta enlazada a una bóveda;
//   · se anuncia la llave de cifrado ANTES de mandar: con ella comprueba el otro lado quién escribe.
import { getWebSocketProxyClient, identitySealing } from '@dotrino/proxy-client'
import { declare } from '@dotrino/compat'
import { getIdentity } from './identity'
import { pendingBox } from './store'
import { createSellerContact, MESSENGER } from '../contact.js'

/** Lo que Trueque dice de sí (§14). El protocolo es el de los mensajes del messenger. */
const MINE = declare({ product: 'trueque', version: __APP_VERSION__, protocol: 2 })

/** @type {Promise<import('../contact.js').SellerContact> | null} */
let opening = null

async function open () {
  const identity = await getIdentity()
  const publickey = identity.me?.publickey
  if (!publickey) throw Object.assign(new Error('vault has no pubkey: cannot identify'), { code: 'no-identity' })
  const encPub = await identity.getEncryptionPubkey()
  const client = getWebSocketProxyClient({
    app: 'trueque',
    // Aquí no se recibe nada: sin esto, esta conexión se llevaba la cola del messenger.
    inbox: false,
    requireSealed: true,
    myEncPub: encPub,
    sealing: identitySealing(identity, { app: MESSENGER })
  })
  await client.connect()
  /** @param {object} d */
  const sign = (d) => identity.signData(d)
  let cert = null
  let acta = null
  try {
    const paper = await identity.getVaultCert()
    cert = paper?.cert || null
    // El acta va solo si trae la credencial de ruta: con ella el pilar manda la ruta, no el acta.
    acta = paper?.acta?.route ? paper.acta : null
  } catch { /* sin bóveda enlazada no hay papel */ }
  await client.identifyAs({ publickey, sign, cert, acta })
  await client.announceEncPub({ publickey, encPub, sign })
  return createSellerContact({ identity, client, version: MINE, pending: pendingBox })
}

const contact = () => (opening ||= open().catch((e) => { opening = null; throw e }))

/**
 * @param {import('../contact.js').Seller} seller  sin `encPub` falla con `code: 'unsealed'`
 * @param {string} text
 * @returns {Promise<'sent' | 'requested'>}
 */
export const contactSeller = async (seller, text) => (await contact()).send(seller, text)

/**
 * Reenvía lo que espera a que acepten. Sin nada pendiente, ni se conecta.
 *
 * @returns {Promise<void>}
 */
export async function retryPending () {
  if ((await pendingBox.list()).length) await (await contact()).retry()
}
