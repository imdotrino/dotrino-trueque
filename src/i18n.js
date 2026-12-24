// Bilingüe es/en (CONVENCIONES §9). Español neutro / tuteo, SIN voseo.
// Lenguaje llano (§9.1): contamos el beneficio, nunca la implementación
// (nada de "proxy", "vault", "pubkey" de cara al usuario).
//
// El idioma lo manda <dotrino-topbar>: él lo persiste en 'dotrino.lang' y avisa
// con el evento 'dotrino-lang'. La app NO tiene toggle ni clave propia; aquí
// solo leemos el mismo criterio para el arranque.

/** @returns {'es'|'en'} */
export function detectLang () {
  try {
    const saved = localStorage.getItem('dotrino.lang')
    if (saved === 'es' || saved === 'en') return saved
  } catch (_) {}
  return (navigator.language || 'es').toLowerCase().startsWith('en') ? 'en' : 'es'
}

/** Todos los textos de la app, por idioma. */
export const messages = {
  es: {
    // Los tres tipos de anuncio (los ids son datos, no se traducen: kinds.js)
    kinds: { sell: 'Vendo', free: 'Regalo', wanted: 'Busco' },
    filterAll: 'Todos',

    errors: {
      identity: 'No pudimos abrir tu identidad. Recarga la página e inténtalo de nuevo.',
      noGeo: 'Tu navegador no puede saber dónde estás.',
      geoDenied: 'No nos diste permiso para saber dónde estás. Actívalo para ver anuncios cerca de ti.',
      geoFail: 'No pudimos saber dónde estás.',
      loadPins: 'No pudimos cargar los anuncios.',
      retry: 'Reintentar',
    },

    controls: {
      tagSearch: 'Buscar por etiqueta: bici, comida…',
      radius: 'Radio',
    },

    radar: {
      locating: 'Buscando dónde estás…',
      needLocation: 'Activa la ubicación',
    },

    myPin: {
      expiresIn: (/** @type {string} */ left) => `expira en ${left}`,
      expired: 'expirado',
      remove: 'Retirar',
    },

    list: {
      title: 'Cerca de ti',
      refresh: 'Actualizar',
      noTitle: '(sin título)',
      contact: 'Contactar',
      under1km: 'a menos de 1 km',
      aboutKm: (/** @type {number} */ km) => `a unos ${km} km`,
      empty: (/** @type {string} */ radius) => `No hay anuncios en ${radius}. Amplía el radio o publica el primero.`,
    },

    publish: {
      fab: 'Publicar anuncio',
      heading: 'Publicar anuncio',
      title: 'Título',
      titlePh: 'Ej: Bici rodado 26, casi nueva',
      price: 'Precio (opcional)',
      pricePh: 'Ej: $80 / negociable',
      tags: 'Etiquetas (opcional, separadas por coma)',
      tagsPh: 'Ej: bici, rodado26, usado',
      expires: 'Vence en',
      ttl1: '1 hora',
      ttl6: '6 horas',
      ttl24: '24 horas (máx)',
      note: 'Tu anuncio desaparece solo cuando vence. Se publica tu zona, de cerca de 1 km, y nunca el punto exacto donde estás.',
      cancel: 'Cancelar',
      submit: 'Publicar',
      submitting: 'Publicando…',
    },

    contact: {
      heading: 'Contactar',
      about: 'Sobre:',
      seller: 'Vendedor',
      message: 'Mensaje',
      note: 'Le llega a su Messenger. Si todavía no son contactos, primero recibe tu solicitud; cuando la acepte, tu mensaje sale la próxima vez que abras Trueque (dentro de 24 horas).',
      close: 'Cerrar',
      send: 'Enviar',
      sending: 'Enviando…',
      draft: (/** @type {string} */ title) => `Hola, me interesa tu anuncio "${title}".`,
    },

    toast: {
      needTitle: 'Ponle un título al anuncio.',
      needLocation: 'Necesitamos saber dónde estás para publicar.',
      published: 'Anuncio publicado.',
      publishFail: 'No pudimos publicar el anuncio.',
      removed: 'Anuncio retirado.',
      removeFail: 'No pudimos retirar el anuncio.',
      rated: 'Calificación publicada. Gracias.',
      sent: 'Mensaje enviado. Sigue la conversación en Messenger.',
      requested: 'Solicitud enviada. Cuando la acepte, le llegará tu mensaje.',
      sendFail: 'No pudimos enviar el mensaje. Inténtalo de nuevo.',
      sendNoKey: 'Este anuncio es de una versión anterior y no admite mensajes en privado. Volverá a estar disponible cuando quien lo publicó lo renueve.',
    },
  },

  en: {
    kinds: { sell: 'For sale', free: 'Free', wanted: 'Wanted' },
    filterAll: 'All',

    errors: {
      identity: "We couldn't open your identity. Reload the page and try again.",
      noGeo: "Your browser can't tell where you are.",
      geoDenied: "You didn't allow us to know where you are. Turn it on to see listings near you.",
      geoFail: "We couldn't tell where you are.",
      loadPins: "We couldn't load the listings.",
      retry: 'Try again',
    },

    controls: {
      tagSearch: 'Search by tag: bike, food…',
      radius: 'Radius',
    },

    radar: {
      locating: 'Finding where you are…',
      needLocation: 'Turn on location',
    },

    myPin: {
      expiresIn: (/** @type {string} */ left) => `expires in ${left}`,
      expired: 'expired',
      remove: 'Take down',
    },

    list: {
      title: 'Near you',
      refresh: 'Refresh',
      noTitle: '(untitled)',
      contact: 'Get in touch',
      under1km: 'less than 1 km away',
      aboutKm: (/** @type {number} */ km) => `about ${km} km away`,
      empty: (/** @type {string} */ radius) => `Nothing within ${radius}. Widen the radius or post the first listing.`,
    },

    publish: {
      fab: 'Post a listing',
      heading: 'Post a listing',
      title: 'Title',
      titlePh: 'e.g. 26-inch bike, barely used',
      price: 'Price (optional)',
      pricePh: 'e.g. $80 / or best offer',
      tags: 'Tags (optional, separated by commas)',
      tagsPh: 'e.g. bike, 26inch, used',
      expires: 'Expires in',
      ttl1: '1 hour',
      ttl6: '6 hours',
      ttl24: '24 hours (max)',
      note: 'Your listing disappears by itself when it expires. It shows your area, about 1 km wide, and never the exact spot where you are.',
      cancel: 'Cancel',
      submit: 'Post',
      submitting: 'Posting…',
    },

    contact: {
      heading: 'Get in touch',
      about: 'About:',
      seller: 'Seller',
      message: 'Message',
      note: "It reaches their Messenger. If you aren't contacts yet, they get your request first; once they accept, your message goes out the next time you open Trueque (within 24 hours).",
      close: 'Close',
      send: 'Send',
      sending: 'Sending…',
      draft: (/** @type {string} */ title) => `Hi, I'm interested in your listing "${title}".`,
    },

    toast: {
      needTitle: 'Give your listing a title.',
      needLocation: 'We need to know where you are to post.',
      published: 'Listing posted.',
      publishFail: "We couldn't post your listing.",
      removed: 'Listing taken down.',
      removeFail: "We couldn't take the listing down.",
      rated: 'Rating published. Thank you.',
      sent: 'Message sent. Carry on the conversation in Messenger.',
      requested: 'Request sent. Once they accept it, they will get your message.',
      sendFail: "We couldn't send your message. Try again.",
      sendNoKey: 'This listing is from an earlier version and cannot receive private messages. It will work again once its owner renews it.',
    },
  },
}
