// Los tipos de anuncio. Los ids son DATOS (viajan en el pin y en el filtro del índice geo): no se
// traducen nunca. Lo único bilingüe es la etiqueta que se muestra (i18n.js).

/** @typedef {'sell' | 'free' | 'wanted'} KindId */

/** Id → variable de color de style.css, en el orden en que se muestran. @type {{ id: KindId, color: string }[]} */
export const KINDS = [
  { id: 'sell', color: 'var(--sell)' },
  { id: 'free', color: 'var(--free)' },
  { id: 'wanted', color: 'var(--wanted)' }
]

/**
 * MIGRACIÓN, CON CADUCIDAD: los ids que se publicaban antes. Un anuncio vive 24 h como máximo, así
 * que un día después de desplegar esto ya no queda ninguno. Se quita el 2027-01-15, con su prueba
 * (test/kinds.test.mjs).
 * @type {Record<KindId, string>}
 */
export const LEGACY_IDS = { sell: 'vendo', free: 'regalo', wanted: 'busco' }

/**
 * @param {unknown} id  el `kind` de un pin, actual o antiguo
 * @returns {{ id: KindId, color: string }} el tipo; uno desconocido se enseña como el primero
 */
export const kindOf = (id) => KINDS.find((k) => k.id === id || LEGACY_IDS[k.id] === id) || KINDS[0]

/**
 * Lo que hay cerca, de un tipo o de todos. El índice filtra por igualdad, así que un tipo son dos
 * consultas mientras exista `LEGACY_IDS`.
 * @param {Pick<import('@dotrino/geo').GeoClient, 'queryRadius'>} geo
 * @param {import('@dotrino/geo').QueryRadiusInput} query
 * @param {'all' | KindId} kind
 * @returns {Promise<import('@dotrino/geo').Pin[]>} sin ordenar
 */
export async function queryByKind (geo, query, kind) {
  if (kind === 'all') return (await geo.queryRadius(query)).pins
  const found = await Promise.all([kind, LEGACY_IDS[kind]].map((id) => geo.queryRadius({ ...query, filter: { kind: id } })))
  return found.flatMap((r) => r.pins)
}
