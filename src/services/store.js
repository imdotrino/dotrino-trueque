// El almacén del usuario (store.dotrino.com), atado a su identidad (CONVENCIONES §4). Aquí solo
// esperan los mensajes a vendedores que todavía no aceptaron la solicitud (../contact.js).
import { Store } from '@dotrino/store'
import { getIdentity } from './identity'

const PENDING = 'trueque.pending'

/** @type {Promise<Store> | null} */
let opening = null
/** @returns {Promise<Store>} */
export function getStore () {
  opening ||= getIdentity().then((identity) => Store.connect({ identity })).catch((e) => { opening = null; throw e })
  return opening
}

/** @type {import('../contact.js').PendingBox} */
export const pendingBox = {
  list: async () => /** @type {import('../contact.js').PendingMessage[]} */ (await (await getStore()).listThread(PENDING)),
  add: async (m) => (await getStore()).appendMessage(PENDING, m),
  remove: async (id) => (await getStore()).removeMessage(PENDING, id)
}
