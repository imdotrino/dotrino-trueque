// Al abrir la app hay que reconocer mi anuncio activo a partir de lo que devuelve el índice.
import test from 'node:test'
import assert from 'node:assert/strict'
import { mineAndOthers, parseTags } from '../src/listing.js'
import { normalizeTags } from '@dotrino/geo'

test('una etiqueta escrita con # no se pierde', () => {
  assert.deepEqual(normalizeTags(parseTags('#bici, #Usado  comida')), ['bici', 'usado', 'comida'])
  assert.deepEqual(parseTags(' # , '), [])
})

const now = 1_000_000
const own = { publickey: 'me', payload: { kind: 'sell', title: 'Bici inventada' }, expiresAt: now + 60000 }
const other = { publickey: 'other', payload: { kind: 'free', title: 'Silla inventada' }, expiresAt: now + 60000 }

test('mi anuncio activo se reconoce al abrir', () => {
  const split = mineAndOthers([other, own], 'me', now)
  assert.deepEqual(split.mine, { payload: own.payload, expiresAt: own.expiresAt })
})

test('mi anuncio vencido no sale', () => {
  assert.equal(mineAndOthers([{ ...own, expiresAt: now }], 'me', now).mine, null)
  assert.equal(mineAndOthers([{ ...own, expiresAt: now - 1 }], 'me', now).mine, null)
})

test('mi anuncio retirado no sale', () => {
  assert.equal(mineAndOthers([other], 'me', now).mine, null)
  assert.equal(mineAndOthers([], 'me', now).mine, null)
  assert.equal(mineAndOthers([own], null, now).mine, null)
})

test('la lista sigue sin enseñar los anuncios propios', () => {
  const split = mineAndOthers([other, own], 'me', now)
  assert.deepEqual(split.others, [other])
})
