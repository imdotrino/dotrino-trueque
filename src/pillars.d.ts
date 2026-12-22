// Pilares sin tipos: solo lo que usa Trueque. (Declaraciones globales, sin import/export arriba.)

/** Versión de la app (package.json), la inyecta vite.config.js con `define`. */
declare const __APP_VERSION__: string

// @dotrino/compat 0.4.0 no publica tipos.
declare module '@dotrino/compat' {
  export interface Declaration { product: string, version: string, protocol: number, speaks: number[] }
  export function declare (d: { product: string, version: string, protocol: number, speaks?: number[] }): Declaration
}
