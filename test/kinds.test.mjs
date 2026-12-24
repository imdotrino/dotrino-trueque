// Los tipos de anuncio van en inglés en el pin, y los publicados con los ids de antes se siguen viendo.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { KINDS, kindOf, queryByKind } from '../src/kinds.js'
import { messages } from '../src/i18n.js'

/** Un índice que filtra como el servidor: por igualdad de `payload.kind`. */
function index (...kinds) {
  const asked = []
  const pins = kinds.map((kind, i) => ({ publickey: `PK${i}`, payload: { kind } }))
  return {
    asked,
    queryRadius: async (q) => { asked.push(q); return { pins: pins.filter((p) => !q.filter || p.payload.kind === q.filter.kind) } }
  }
}

test('cada tipo tiene etiqueta en los dos idiomas y color', () => {
  const css = readFileSync(new URL('../src/style.css', import.meta.url), 'utf8')
  const ids = KINDS.map((k) => k.id)
  assert.deepEqual(ids, ['sell', 'free', 'wanted'])
  for (const lang of ['es', 'en']) assert.deepEqual(Object.keys(messages[lang].kinds), ids)
  for (const id of ids) assert.match(css, new RegExp(`--${id}: #`))
})

test('un anuncio con el id de antes se enseña con su tipo', () => {
  assert.deepEqual(['vendo', 'regalo', 'busco'].map((id) => kindOf(id).id), ['sell', 'free', 'wanted'])
  assert.deepEqual(['sell', 'free', 'wanted'].map((id) => kindOf(id).id), ['sell', 'free', 'wanted'])
  assert.equal(kindOf(undefined).id, 'sell')
})

test('filtrar por un tipo encuentra los nuevos y los de antes, y no los otros', async () => {
  const geo = index('free', 'regalo', 'sell', 'busco')
  const q = { lat: 0, lng: 0, radiusMeters: 2000, tags: ['x'] }
  assert.deepEqual((await queryByKind(geo, q, 'free')).map((p) => p.payload.kind), ['free', 'regalo'])
  assert.ok(geo.asked.every((a) => a.radiusMeters === 2000 && a.tags[0] === 'x'))
})

test('sin filtro es una sola consulta', async () => {
  const geo = index('free', 'vendo')
  assert.equal((await queryByKind(geo, { lat: 0, lng: 0, radiusMeters: 2000 }, 'all')).length, 2)
  assert.equal(geo.asked.length, 1)
  assert.equal(geo.asked[0].filter, undefined)
})
