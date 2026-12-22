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
 * La distancia entre dos zonas, en km enteros: `null` es «a menos de 1 km». Con zonas de 1 km,
 * un decimal o los metros serían una precisión que no hay.
 * @param {number} meters
 * @returns {number | null}
 */
export const roughKm = (meters) => meters < 1000 ? null : Math.round(meters / 1000)
