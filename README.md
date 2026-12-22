# Trueque

> **Parte del ecosistema [Dotrino](https://dotrino.com).** Dotrino es un ecosistema de aplicaciones centradas en la privacidad de los datos: tu información es tuya, y las decisiones sobre ella también — qué compartes, con quién, cuándo y por qué. Sin anuncios, sin cookies, sin rastreo de datos, sin vender tu identidad a nadie.

Anuncios **georreferenciados efímeros** cerca tuyo. Publicás *vendo / regalo /
busco*, descubrís lo que hay alrededor por radio, y cerrás el trato por
mensajería. El anuncio vive **como máximo 24 h** y **no se guarda tu ubicación
ni tu historial**.

Primera app del ecosistema Dotrino sobre el pilar de **descubrimiento geo**
(`geo.dotrino.com`).

## Cómo funciona

1. **Publicás** un pin firmado con tu identidad del vault (`id.dotrino.com`):
   `{ kind, title, price? }` + tu **zona** (celda fija de ~1 km, `src/coarse.js`),
   nunca el punto exacto. Un pin por identidad (se reemplaza, sin historial),
   TTL ≤ 24 h.
2. **Descubrís** por radio con `queryRadius` (PostGIS). Vista de **radar de
   proximidad** sin tiles de terceros — nadie ve tu mapa.
3. **Contactas** al dueño de un anuncio (`src/contact.js`): sellado, a su
   messenger. Si ya son contactos, el mensaje entra en su chat; si no, le va una
   solicitud y el mensaje espera hasta 24 h a que la acepte. El trato real ocurre
   ahí, no en el índice geo.

## Piezas del ecosistema que usa

- `@dotrino/geo` — cliente del índice geo (publicar/consultar).
- `@dotrino/identity` — vault: firma los pines y los mensajes.
- `@dotrino/proxy-client` — transporte para el contacto.
- `@dotrino/store` — almacén del usuario (preferencias/datos).
- `<dotrino-support>` — UI de soporte del ecosistema.

## Privacidad

No hay backend que guarde anuncios de forma durable: el índice geo es efímero
(overwrite, sin trails, purga continua). El contenido compartible no viaja por el
servidor de la app. SEO/analítica solo de la cáscara (GoatCounter cookieless),
nunca de tu contenido. Ver `CLAUDE.md` del ecosistema.

## Desarrollo

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # dist/
```

Despliegue: GitHub Pages vía Actions (`.github/workflows/deploy.yml`) a
`https://trueque.dotrino.com/`.

---

Parte del ecosistema **[Dotrino](https://dotrino.com/)** · *tu información,
en tu servidor, bajo tus reglas*.
