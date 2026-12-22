// Lo que sale del aparato al publicar un anuncio es la ZONA (~1 km), nunca el punto exacto.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createGeoClient } from '@dotrino/geo'
import { listingPin, roughKm } from '../src/listing.js'
import { coarsePosition } from '../src/coarse.js'
import { messages } from '../src/i18n.js'

const HOME = { lat: -0.180653, lng: -78.467834 }

test('el anuncio firmado y enviado no lleva el punto exacto', async () => {
  const signed = []; const sent = []
  const geo = createGeoClient({
    getPublicKeyJwk: async () => '{"kty":"EC"}',
    signData: async (d) => { signed.push(d); return { signature: 's', publickey: 'PK' } },
    fetch: async (_u, o) => { sent.push(o.body); return { ok: true, status: 200, json: async () => ({ ok: true }) } }
  })
  await geo.publishPin(listingPin(HOME, { payload: { kind: 'vendo', title: 'Bici' }, tags: ['x'], ttlMs: 1000 }))
  assert.deepEqual({ lat: signed[0].lat, lng: signed[0].lng }, coarsePosition(HOME.lat, HOME.lng))
  for (const exact of ['0.1806', '78.4678']) assert.ok(!sent[0].includes(exact), exact)
})

test('la misma celda que @dotrino/geo (valores fijos, para que las copias no se separen)', () => {
  assert.deepEqual(coarsePosition(-0.180653, -78.467834), { lat: -0.185, lng: -78.465 })
  assert.deepEqual(coarsePosition(40.416775, -3.70379), { lat: 40.415, lng: -3.703893 })
})

test('las coordenadas del navegador solo se leen para reducirlas a la zona', () => {
  const src = readFileSync(new URL('../src/App.vue', import.meta.url), 'utf8')
  const uses = src.split('\n').filter((l) => l.includes('.coords.'))
  assert.deepEqual(uses.map((l) => l.trim()), ['pos.value = coarsePosition(p.coords.latitude, p.coords.longitude)'])
})

test('la distancia se dice en km enteros, y por debajo de 1 km sin número', () => {
  assert.equal(roughKm(0), null)
  assert.equal(roughKm(999), null)
  assert.equal(roughKm(1113), 1)
  assert.equal(roughKm(2600), 3)
  assert.equal(messages.es.list.under1km, 'a menos de 1 km')
  assert.equal(messages.es.list.aboutKm(3), 'a unos 3 km')
})
