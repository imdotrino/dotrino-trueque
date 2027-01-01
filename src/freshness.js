/**
 * Qué respuestas de consultas repetidas siguen valiendo. Se descartan las más viejas que la última
 * aplicada; no las que solo tienen otra consulta detrás, porque con respuestas más lentas que el
 * sondeo no se aplicaría ninguna.
 */
export function latestOnly () {
  let sent = 0
  let floor = 0
  return {
    /** @returns {number} el turno de una consulta que sale */
    start: () => ++sent,
    /**
     * @param {number} turn
     * @returns {boolean} `false` si su respuesta ya no vale; si vale, las anteriores dejan de valer
     */
    accept (turn) {
      if (turn < floor) return false
      floor = turn
      return true
    },
    /** Lo que ya está en camino deja de valer (cambió lo que se pregunta). */
    invalidate () { floor = sent + 1 }
  }
}
