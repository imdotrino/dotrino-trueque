// Lo que se publica de un anuncio y cómo se dice a qué distancia queda. Sin nada del navegador,
// para poder probar qué sale de aquí.
import { coarsePosition } from './coarse.js'

/**
 * El pin de un anuncio, con la zona (~1 km) y nunca con el punto exacto.
 * @param {{ lat: number, lng: number }} pos
 * @param {{ payload: Record<string, unknown>, tags: string[], ttlMs: number }} ad
 * @returns {import('@dotrino/geo').PublishPinInput}
 */
export const listingPin = (pos, { payload, tags, ttlMs }) => ({ ...coarsePosition(pos.lat, pos.lng), payload, tags, ttlMs })

/**
 * Etiquetas escritas a mano → lista: separadas por espacios o comas, sin vacías. El `#` inicial se
 * quita: el índice descarta sin avisar una etiqueta que lo lleve.
 * @param {string} str
 * @returns {string[]}
 */
export const parseTags = (str) => str.split(/[\s,]+/).map(s => s.replace(/^#+/, '')).filter(Boolean)

/**
 * La distancia entre dos zonas, en km enteros: `null` es «a menos de 1 km». Con zonas de 1 km,
 * un decimal o los metros serían una precisión que no hay.
 * @param {number} meters
 * @returns {number | null}
 */
export const roughKm = (meters) => meters < 1000 ? null : Math.round(meters / 1000)

/**
 * Separa los pines que devolvió el índice: mi anuncio activo (si sigue publicado y no venció)
 * y los de los demás. El retirado no vuelve en la respuesta; el vencido se descarta igual.
 * @template {{ publickey: string, payload: unknown, expiresAt: number }} P
 * @param {P[]} pins
 * @param {string | null} mine
 * @param {number} [now]
 * @returns {{ mine: { payload: P['payload'], expiresAt: number } | null, others: P[] }}
 */
export const mineAndOthers = (pins, mine, now = Date.now()) => {
  const own = mine ? pins.find(p => p.publickey === mine) : null
  return {
    mine: own && own.expiresAt > now ? { payload: own.payload, expiresAt: own.expiresAt } : null,
    others: pins.filter(p => p.publickey !== mine)
  }
}
