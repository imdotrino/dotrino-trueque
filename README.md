# Trueque

> **Parte del ecosistema [Dotrino](https://dotrino.com).** Dotrino es un ecosistema de aplicaciones centradas en la privacidad de los datos: tu información es tuya, y las decisiones sobre ella también — qué compartes, con quién, cuándo y por qué. Sin anuncios, sin cookies, sin rastreo de datos, sin vender tu identidad a nadie.

Anuncios que duran poco para vender, regalar o buscar cosas cerca de ti. Publicas,
ves lo que hay alrededor y cierras el trato por Messenger. El anuncio vive **24 h
como máximo** y muestra tu **zona** (~1 km), nunca el punto exacto.

App: <https://trueque.dotrino.com/> · Cómo se usa:
[wiki](https://wiki.dotrino.com/apps/trueque/)

## Cómo funciona

1. **Publicas** un pin firmado con tu identidad (`id.dotrino.com`):
   `{ kind, title, price?, encPub }`, etiquetas y tu **zona** (celda fija de ~1 km,
   `src/coarse.js`). Un pin por identidad: el nuevo reemplaza al anterior, sin
   historial. Dura 1, 6 o 24 h y se puede retirar antes. Al volver a abrir la
   app, tu anuncio activo se reconoce y sigue disponible para retirarlo.
   - `kind` es `sell`, `free` o `wanted` (`src/kinds.js`). Hasta el 2027-01-15 se
     leen también los ids anteriores (`vendo`, `regalo`, `busco`).
   - `encPub` es tu llave pública de cifrado: con ella te escriben en privado.
2. **Descubres** con `queryRadius`, de 1 a 10 km, por tipo y por etiquetas. La lista
   y el **radar** se dibujan en el aparato, sin mapas de terceros. Las distancias van
   en km enteros.
3. **Contactas** a quien publicó (`src/contact.js`): sellado, a su Messenger. Si ya
   son contactos, el mensaje entra en su chat; si no, le va una solicitud y el
   mensaje espera hasta 24 h a que la acepte. Se reenvía mientras Trueque está
   abierto.
4. **Ves su perfil y su reputación** antes del trato, y puedes calificarlo después.

## Piezas del ecosistema que usa

- `@dotrino/geo` — índice de anuncios por zona (`geo.dotrino.com`).
- `@dotrino/identity` — firma los pines y sella los mensajes.
- `@dotrino/proxy-client` — transporte del mensaje al vendedor.
- `@dotrino/profile` — tarjeta de perfil, libreta de amigos y solicitudes.
- `@dotrino/reputation` — reputación y calificaciones.
- `@dotrino/store` — los mensajes que esperan a que acepten la solicitud.
- `@dotrino/compat` — la versión que la app anuncia.
- `@dotrino/topbar`, `theme`, `nav`, `install`, `prerender` — barra, tema, volver,
  instalar y HTML con contenido.

## Privacidad

La posición del aparato se reduce a la zona al leerla: ni al publicar ni al buscar
sale el punto exacto. El índice guarda el pin hasta que vence o se retira, y no
conserva los anteriores. Los mensajes van cifrados de extremo a extremo. La
analítica (GoatCounter, sin cookies) solo cuenta visitas a la página.

## Desarrollo

```bash
npm ci
npm run dev          # http://localhost:5173
npm run type-check   # JSDoc comprobado con vue-tsc (strict)
npm test             # la prueba del contacto usa ../dotrino-messenger; sin él, se salta
npm run build        # dist/
```

**Despliegue:** `git push origin main`. La forja del ecosistema (`dotrino-forge`)
corre `npm ci`, `type-check` y `build`, y publica `dist/`. No hay workflow en el
repo: si `type-check` falla, no se despliega.
