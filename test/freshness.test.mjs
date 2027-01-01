// Qué respuestas del índice se aplican cuando hay varias consultas en camino.
import test from 'node:test'
import assert from 'node:assert/strict'
import { latestOnly } from '../src/freshness.js'

test('una respuesta vale aunque ya haya salido otra consulta', () => {
  const q = latestOnly()
  const first = q.start()
  const second = q.start()
  assert.equal(q.accept(first), true)
  assert.equal(q.accept(second), true)
})

test('se descarta la más vieja que la última aplicada', () => {
  const q = latestOnly()
  const first = q.start()
  const second = q.start()
  assert.equal(q.accept(second), true)
  assert.equal(q.accept(first), false)
  assert.equal(q.accept(second), true, 'preguntar otra vez por la aplicada no la descarta')
})

test('invalidar descarta todo lo que estaba en camino y deja pasar lo nuevo', () => {
  const q = latestOnly()
  const first = q.start()
  const second = q.start()
  q.invalidate()
  assert.equal(q.accept(first), false)
  assert.equal(q.accept(second), false)
  assert.equal(q.accept(q.start()), true)
})
