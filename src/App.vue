<script setup>
import { ref, shallowRef, reactive, computed, onMounted, onUnmounted, watch, watchEffect, nextTick } from 'vue'
import { initIdentity, getMyPubkey, getIdentity, getEncryptionPubkey } from './services/identity'
import { getGeo } from './services/geo'
import { contactSeller, retryPending } from './services/proxy'
import { coarsePosition } from './coarse.js'
import { listingPin, roughKm, mineAndOthers, parseTags } from './listing.js'
import { KINDS, kindOf, queryByKind } from './kinds.js'
import { latestOnly } from './freshness.js'
import { getReputation } from './services/reputation'
import { createVaultProfileProvider } from '@dotrino/profile'
import '@dotrino/profile'
import { useBackLayer } from '@dotrino/nav/vue'
// Barra superior estándar del ecosistema (CONVENCIONES §5): trae marca, volver,
// perfil (§6.1), toggle de idioma (§9) y moneda de support en un solo componente.
import '@dotrino/topbar'
import { detectLang, messages } from './i18n'

// Idioma (§9): el dueño es el <dotrino-topbar> — él lo persiste ('dotrino.lang'),
// pone el <html lang> y nos avisa por 'dotrino-lang'. Aquí solo lo reflejamos.
const lang = ref(detectLang())
const t = computed(() => messages[lang.value])
/** @param {CustomEvent<{ lang?: string }>} e */
function onLang (e) { lang.value = e.detail?.lang === 'en' ? 'en' : 'es' }

/** @typedef {import('./kinds.js').KindId} KindId */
/**
 * Un anuncio del índice geo, con lo que esta app pone en su `payload`.
 *
 * @typedef {import('@dotrino/geo').Pin & { payload: { kind?: string, title?: string, price?: string, encPub?: string } }} Listing
 */
/** @param {unknown} id */
const kindLabel = id => t.value.kinds[kindOf(id).id]

const ready = ref(false)
// Los errores se guardan por CLAVE, no como texto ya traducido: así el banner
// visible cambia de idioma al vuelo si se toca el toggle con el error en pantalla.
/** @typedef {keyof typeof messages.es.errors} ErrorKey */
/** @type {import('vue').Ref<'' | ErrorKey>} */
const idErrorKey = ref('')
const idError = computed(() => idErrorKey.value ? t.value.errors[idErrorKey.value] : '')
/** @type {import('vue').Ref<{ lat: number, lng: number } | null>} */
const pos = ref(null)            // { lat, lng }
const locating = ref(false)
/** @type {import('vue').Ref<'' | ErrorKey>} */
const geoErrorKey = ref('')
const geoError = computed(() => geoErrorKey.value ? t.value.errors[geoErrorKey.value] : '')

/** @type {import('vue').Ref<Listing[]>} */
const pins = ref([])
const loading = ref(false)
/** @type {import('vue').Ref<'' | ErrorKey>} */
const netErrorKey = ref('')
const netError = computed(() => netErrorKey.value ? t.value.errors[netErrorKey.value] : '')

const radiusMeters = ref(2000)
/** @type {import('vue').Ref<'all' | KindId>} */
const filter = ref('all')

/** @type {import('vue').Ref<{ payload: Listing['payload'], expiresAt: number } | null>} */
const myPin = ref(null)          // { payload, expiresAt }
const now = ref(Date.now())

const showPublish = ref(false)
const form = reactive({ kind: /** @type {KindId} */ ('sell'), title: '', price: '', tags: '', ttlH: 6 })
const publishing = ref(false)

/** @type {import('vue').Ref<Listing | null>} */
const contactTarget = ref(null)
const contactText = ref('')
const sending = ref(false)

// Volver unificado (@dotrino/nav): el botón físico / chevron
// cierra el modal abierto antes de salir hacia dotrino.com.
useBackLayer(showPublish)
useBackLayer(contactTarget, { onClose: () => { contactTarget.value = null } })

// Igual que los errores: guardamos la clave, el texto lo resuelve el idioma activo.
/** @typedef {keyof typeof messages.es.toast} ToastKey */
/** @type {import('vue').Ref<'' | ToastKey>} */
const toastKey = ref('')
const toast = computed(() => toastKey.value ? t.value.toast[toastKey.value] : '')
/** @type {ReturnType<typeof setTimeout> | undefined} */
let toastTimer
/** @param {ToastKey} key */
function flash (key) {
  toastKey.value = key
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => (toastKey.value = ''), 3000)
}

const radiusLabel = computed(() => `${radiusMeters.value / 1000} km`)

const myPinLeft = computed(() => {
  if (!myPin.value) return ''
  const ms = myPin.value.expiresAt - now.value
  if (ms <= 0) return t.value.myPin.expired
  const h = Math.floor(ms / 3600000)
  const m = Math.floor((ms % 3600000) / 60000)
  return h > 0 ? `${h} h ${m} min` : `${m} min`
})

/** @param {number} m metros */
function fmtDist (m) {
  const km = roughKm(m)
  return km === null ? t.value.list.under1km : t.value.list.aboutKm(km)
}

// ---- arranque ----
/** @type {ReturnType<typeof setInterval> | undefined} */
let poll
/** @type {ReturnType<typeof setInterval> | undefined} */
let clock
/** @type {ReturnType<typeof setInterval> | undefined} */
let resendTimer
/** @type {number | null} */
let watchId = null

onMounted(async () => {
  try {
    identityInst.value = await initIdentity()
    ready.value = true
  } catch (e) {
    idErrorKey.value = 'identity'
    console.warn(e)
  }
  // Reputación para el modal de perfil del topbar (sin ella, el botón solo abre
  // la ficha sin web-of-trust).
  if (identityInst.value) {
    try { reputationInst.value = await getReputation() } catch (_) { /* sin registro */ }
  }
  startLocate()
  poll = setInterval(() => { if (pos.value && ready.value) refresh() }, 15000)
  if (ready.value) {
    // Lo que se le escribió a alguien que aún no aceptaba la solicitud (contact.js).
    const resend = () => retryPending().catch((e) => console.warn('[trueque] pending messages:', e))
    resend()
    resendTimer = setInterval(resend, 10 * 60 * 1000)
  }
  clock = setInterval(() => {
    now.value = Date.now()
    if (myPin.value && myPin.value.expiresAt <= now.value) myPin.value = null
  }, 30000)
})

onUnmounted(() => {
  clearInterval(poll); clearInterval(clock); clearInterval(resendTimer)
  stopWatching()
})

function stopWatching () {
  if (watchId != null) navigator.geolocation.clearWatch(watchId)
  watchId = null
}

function startLocate () {
  if (!('geolocation' in navigator)) { geoErrorKey.value = 'noGeo'; return }
  locating.value = true
  geoErrorKey.value = ''
  stopWatching()
  navigator.geolocation.getCurrentPosition(onPos, onGeoErr, { enableHighAccuracy: true, timeout: 12000 })
  watchId = navigator.geolocation.watchPosition(onPos, onGeoErr, { enableHighAccuracy: true, maximumAge: 10000 })
}
/** @param {GeolocationPosition} p */
function onPos (p) {
  locating.value = false
  geoErrorKey.value = '' // un fallo anterior (la primera lectura tardó) ya no es cierto
  const first = !pos.value
  // La ZONA (~1 km) y no el punto: lo exacto no pasa de esta línea, ni al publicar ni al
  // preguntar qué hay cerca.
  const before = pos.value
  pos.value = coarsePosition(p.coords.latitude, p.coords.longitude)
  const moved = !first && (pos.value.lat !== before?.lat || pos.value.lng !== before?.lng)
  if (moved) queries.invalidate()
  drawRadar()
  if ((first || moved) && ready.value) refresh()
}
/** @param {GeolocationPositionError} e */
function onGeoErr (e) {
  locating.value = false
  if (e.code === 1) forgetPosition()
  else if (pos.value) return // a slower reading timed out, but we already have a position
  geoErrorKey.value = e.code === 1 ? 'geoDenied' : 'geoFail'
}
/** Permission withdrawn: nothing derived from the position stays, and nothing else is asked. */
function forgetPosition () {
  stopWatching()
  queries.invalidate()
  pos.value = null
  loading.value = false
  netErrorKey.value = ''
  dropListings()
}
/** The ads on screen no longer answer what is being asked: they must not stay contactable. */
function dropListings () {
  pins.value = []
  drawRadar()
}

// ---- consultar ----
// Una respuesta que llega tarde devolvería el anuncio ya retirado, o los de otro filtro: no vale si
// ya se aplicó una más nueva, ni si cambió lo que se pregunta (`invalidate`).
const queries = latestOnly()

async function refresh () {
  if (!pos.value || !ready.value) return
  const query = queries.start()
  loading.value = true
  netErrorKey.value = ''
  try {
    /** @type {import('@dotrino/geo').QueryRadiusInput} */
    const q = { lat: pos.value.lat, lng: pos.value.lng, radiusMeters: radiusMeters.value, limit: 100 }
    const tags = parseTags(searchTags.value)
    if (tags.length) q.tags = tags
    const got = /** @type {Listing[]} */ (await queryByKind(getGeo(), q, filter.value))
    if (!queries.accept(query)) return
    const split = mineAndOthers(got, getMyPubkey(), now.value)
    if (split.mine) myPin.value = split.mine
    else if (myPin.value && myPin.value.expiresAt <= now.value) myPin.value = null
    pins.value = split.others.sort((a, b) => a.distanceMeters - b.distanceMeters)
    await nextTick(); drawRadar()
  } catch (e) {
    if (queries.accept(query)) netErrorKey.value = 'loadPins'
    console.warn(e)
  } finally {
    if (queries.accept(query)) loading.value = false
  }
}
const searchTags = ref('')   // búsqueda por etiquetas (overlap)
/** @type {ReturnType<typeof setTimeout> | undefined} */
let tagDebounce
watch(filter, dropListings)
watch([radiusMeters, filter],() => { queries.invalidate(); if (pos.value && ready.value) refresh() })
watch(searchTags, () => { queries.invalidate(); dropListings(); loading.value = !!pos.value && ready.value; clearTimeout(tagDebounce); tagDebounce = setTimeout(() => { if (pos.value && ready.value) refresh() }, 400) })

// ---- publicar ----
async function doPublish () {
  if (!form.title.trim()) { flash('needTitle'); return }
  if (!pos.value) { flash('needLocation'); return }
  publishing.value = true
  try {
    /** @type {Listing['payload']} */
    const payload = { kind: form.kind, title: form.title.trim().slice(0, 80) }
    // Mi llave de cifrado va en el pin, que está firmado: es lo que permite que me
    // escriban en privado sin que el proxio lea el mensaje (CONVENCIONES §4.1).
    // Es una clave PÚBLICA; no revela nada.
    try { payload.encPub = await getEncryptionPubkey() } catch { /* sin llave, el pin
      sigue siendo válido: quien quiera escribir verá que no se puede sellar */ }
    if (form.kind === 'sell' && form.price.trim()) payload.price = form.price.trim().slice(0, 24)
    const tags = parseTags(form.tags)
    const ttlMs = Number(form.ttlH) * 3600 * 1000
    const res = await getGeo().publishPin(listingPin(pos.value, { payload, tags, ttlMs }))
    myPin.value = { payload, expiresAt: res.expiresAt }
    showPublish.value = false
    form.title = ''; form.price = ''; form.tags = ''
    flash('published')
    refresh()
  } catch (e) {
    flash('publishFail')
    console.warn(e)
  } finally {
    publishing.value = false
  }
}
async function removeMine () {
  try {
    await getGeo().removePin()
    queries.invalidate()
    myPin.value = null
    flash('removed')
    refresh()
  } catch (e) { flash('removeFail'); console.warn(e) }
}

// ---- contactar (handoff por el proxy) + perfil/reputación ----
// El perfil + reputación del vendedor (y el calificarlo) lo maneja la tarjeta
// compartida <dotrino-profile> dentro del modal de contacto.
/** @param {Listing} pin */
function openContact (pin) {
  contactTarget.value = pin
  // Borrador en el idioma activo; a partir de aquí es texto del usuario y no se retraduce.
  contactText.value = t.value.contact.draft(pin.payload?.title || '')
}

// Provider del perfil: cablea identidad + registro de reputación del ecosistema.
/** @type {ReturnType<typeof createVaultProfileProvider> | null} */
let _profileProvider = null
async function ensureProfileProvider () {
  if (_profileProvider) return _profileProvider
  try {
    const [identity, reputation] = await Promise.all([getIdentity(), getReputation()])
    if (reputation) _profileProvider = createVaultProfileProvider({ identity, reputation })
  } catch (_) { /* sin provider el componente muestra "registro no disponible" */ }
  return _profileProvider
}
/** @param {unknown} el  el <dotrino-profile> montado (o null al desmontar) */
function bindProfile (el) {
  if (!el) return
  const card = /** @type {{ provider?: unknown }} */ (el)
  ensureProfileProvider().then((p) => { if (p) card.provider = p })
}
function onProfileRate () { flash('rated') }

// "Mi perfil" (§6.1): el topbar es dueño del botón Y del modal <dotrino-profile
// mode="self">. Solo le pasamos las instancias del vault + el tema; así la app no
// fija la versión de @dotrino/profile (viaja dentro de @dotrino/topbar).
// shallowRef y no ref: un ref envuelve la instancia en un Proxy reactivo, y el puente
// con el iframe de la bóveda no sabe clonar un Proxy por postMessage.
/** @type {import('vue').ShallowRef<import('@dotrino/identity').Identity | null>} */
const identityInst = shallowRef(null)
/** @type {import('vue').ShallowRef<import('@dotrino/reputation').VaultReputation | null>} */
const reputationInst = shallowRef(null)
/** @type {import('vue').Ref<import('@dotrino/topbar').DotrinoTopbar | null>} */
const topbarRef = ref(null)
watchEffect(() => {
  const tb = topbarRef.value
  if (!tb) return
  tb.identity = identityInst.value ?? null
  tb.reputation = reputationInst.value ?? null
})

async function sendContact () {
  if (!contactTarget.value) return
  sending.value = true
  try {
    const { publickey: pubkey, payload } = contactTarget.value
    flash(await contactSeller({ pubkey, encPub: payload?.encPub, title: payload?.title || '' }, contactText.value.trim().slice(0, 280)))
    contactTarget.value = null
  } catch (e) {
    // Se distingue por CÓDIGO, no por el texto: el mensaje está traducido. Un anuncio
    // sin llave de cifrado no es un fallo de red, y decir «inténtalo de nuevo» haría
    // que el usuario reintentara algo que no puede funcionar.
    flash(/** @type {{ code?: string } | null | undefined} */ (e)?.code === 'unsealed' ? 'sendNoKey' : 'sendFail')
    console.warn(e)
  } finally {
    sending.value = false
  }
}
// ---- radar (proximidad, sin tiles de terceros) ----
/** @type {import('vue').Ref<HTMLCanvasElement | null>} */
const canvas = ref(null)
function drawRadar () {
  const cv = canvas.value
  if (!cv) return
  const dpr = window.devicePixelRatio || 1
  const size = cv.clientWidth
  cv.width = size * dpr; cv.height = size * dpr
  const ctx = cv.getContext('2d')
  if (!ctx) throw new Error('could not get a 2d canvas context')
  ctx.scale(dpr, dpr)
  const cx = size / 2, cy = size / 2, R = size / 2 - 6
  ctx.clearRect(0, 0, size, size)

  // anillos
  // El color del tema (claro u oscuro) sale del CSS: la regla .radar le pone color: var(--accent).
  const accent = getComputedStyle(cv).color
  ctx.strokeStyle = accent
  ctx.globalAlpha = 0.25
  ctx.lineWidth = 1
  for (const f of [0.33, 0.66, 1]) {
    ctx.beginPath(); ctx.arc(cx, cy, R * f, 0, Math.PI * 2); ctx.stroke()
  }
  // ejes
  ctx.beginPath(); ctx.moveTo(cx - R, cy); ctx.lineTo(cx + R, cy)
  ctx.moveTo(cx, cy - R); ctx.lineTo(cx, cy + R); ctx.stroke()

  // yo
  ctx.globalAlpha = 1
  ctx.fillStyle = accent
  ctx.beginPath(); ctx.arc(cx, cy, 5, 0, Math.PI * 2); ctx.fill()

  if (!pos.value) return
  const mLat = 111320
  const mLng = 111320 * Math.cos(pos.value.lat * Math.PI / 180)
  // Los de mi misma zona no tienen rumbo: van en un anillo pequeño alrededor de mí, repartidos.
  const here = pins.value.filter((p) => p.distanceMeters < 1)
  for (const p of pins.value) {
    const dx = (p.lng - pos.value.lng) * mLng
    const dy = (p.lat - pos.value.lat) * mLat
    const d = Math.min(radiusMeters.value, p.distanceMeters || Math.hypot(dx, dy))
    const i = here.indexOf(p)
    const ang = i < 0 ? Math.atan2(dx, dy) : (i / here.length) * Math.PI * 2 // 0 = norte
    const rr = i < 0 ? (d / radiusMeters.value) * R : 18
    const x = cx + Math.sin(ang) * rr
    const y = cy - Math.cos(ang) * rr
    // El canvas no entiende var(--x): se lee el valor de la variable.
    ctx.fillStyle = getComputedStyle(cv).getPropertyValue(`--${kindOf(p.payload?.kind).id}`).trim()
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill()
  }
}
window.addEventListener('resize', drawRadar)
</script>

<template>
  <div class="app">
    <!-- Barra superior estándar (§5): marca + volver + idioma + perfil + support.
         El toggle ES/EN del topbar es el ÚNICO selector de idioma de la app: él
         persiste la preferencia y nos avisa por 'dotrino-lang'.
         `:lang.attr`: OJO, tiene que ir como ATRIBUTO. Vue, en un custom element,
         prefiere la propiedad cuando `'lang' in el` (y `lang` es nativa de
         HTMLElement, así que siempre lo está); forzando el atributo nos aseguramos
         de que el componente lo lea con getAttribute('lang'). -->
    <dotrino-topbar
      ref="topbarRef"
      class="topbar"
      brand="Trueque"
      icon="/icon.svg"
      brand-href="./"
      :lang.attr="lang"
      profile theme
      support-href="https://ko-fi.com/dotrino"
      support-repo="imdotrino/dotrino-trueque"
      support-discord="https://discord.gg/D648uq7cth"
      @dotrino-lang="onLang">
      <dotrino-install slot="end" class="cc-install" data-testid="install-btn" :lang.attr="lang"></dotrino-install>
    </dotrino-topbar>

    <main class="main">
      <p v-if="idError" class="banner err">{{ idError }}</p>
      <p v-if="geoError" class="banner err">
        {{ geoError }}
        <button class="btn small" @click="startLocate">{{ t.errors.retry }}</button>
      </p>

      <!-- controles -->
      <div class="controls">
        <div class="chips">
          <button class="chip" :class="{ on: filter === 'all' }" @click="filter = 'all'">{{ t.filterAll }}</button>
          <button v-for="k in KINDS" :key="k.id" class="chip"
                  :class="{ on: filter === k.id }"
                  :style="filter === k.id ? { background: k.color, color: '#04140f', borderColor: 'transparent' } : {}"
                  @click="filter = k.id">{{ t.kinds[k.id] }}</button>
        </div>
        <input class="tagSearch" v-model="searchTags" maxlength="80"
               :placeholder="t.controls.tagSearch" />
        <div class="radius">
          <span class="muted">{{ t.controls.radius }}</span>
          <input type="range" min="1000" max="10000" step="500" v-model.number="radiusMeters" />
          <strong>{{ radiusLabel }}</strong>
        </div>
      </div>

      <!-- radar -->
      <div class="radarWrap">
        <canvas ref="canvas" class="radar"></canvas>
        <div v-if="locating" class="radarHint">{{ t.radar.locating }}</div>
        <div v-else-if="!pos" class="radarHint">{{ t.radar.needLocation }}</div>
        <div v-else class="radarScale">{{ radiusLabel }}</div>
      </div>

      <!-- mi anuncio -->
      <div v-if="myPin" class="myPin">
        <span class="badge" :style="{ background: kindOf(myPin.payload.kind).color }">{{ kindLabel(myPin.payload.kind) }}</span>
        <span class="myTitle">{{ myPin.payload.title }}</span>
        <span class="muted ttl">{{ t.myPin.expiresIn(myPinLeft) }}</span>
        <button class="btn danger small" @click="removeMine">{{ t.myPin.remove }}</button>
      </div>

      <!-- lista -->
      <div class="listHead">
        <h2>{{ t.list.title }} <span class="muted" v-if="!loading">({{ pins.length }})</span></h2>
        <button class="btn ghost small" :disabled="loading || !pos" @click="refresh">{{ loading ? '…' : t.list.refresh }}</button>
      </div>
      <p v-if="netError" class="banner err">{{ netError }}</p>

      <ul class="list">
        <li v-for="p in pins" :key="p.publickey" class="card">
          <span class="badge" :style="{ background: kindOf(p.payload?.kind).color }">{{ kindLabel(p.payload?.kind) }}</span>
          <div class="cardBody">
            <div class="cardTitle">{{ p.payload?.title || t.list.noTitle }}</div>
            <div class="cardMeta">
              <span v-if="p.payload?.price" class="price">{{ p.payload.price }}</span>
              <span class="muted">{{ fmtDist(p.distanceMeters) }}</span>
            </div>
          </div>
          <button class="btn primary small" @click="openContact(p)">{{ t.list.contact }}</button>
        </li>
        <li v-if="!pins.length && pos && !loading && !netError" class="empty">
          {{ t.list.empty(radiusLabel) }}
        </li>
      </ul>
    </main>

    <!-- FAB publicar -->
    <button class="fab" :disabled="!ready || !pos" @click="showPublish = true"
            :title="t.publish.fab" :aria-label="t.publish.fab">+</button>

    <!-- modal publicar -->
    <div v-if="showPublish" class="modal" @click.self="showPublish = false">
      <div class="sheet">
        <h3>{{ t.publish.heading }}</h3>
        <div class="kindPick">
          <button v-for="k in KINDS" :key="k.id" class="chip"
                  :class="{ on: form.kind === k.id }"
                  :style="form.kind === k.id ? { background: k.color, color: '#04140f', borderColor: 'transparent' } : {}"
                  @click="form.kind = k.id">{{ t.kinds[k.id] }}</button>
        </div>
        <label class="fld">
          <span>{{ t.publish.title }}</span>
          <input v-model="form.title" maxlength="80" :placeholder="t.publish.titlePh" />
        </label>
        <label v-if="form.kind === 'sell'" class="fld">
          <span>{{ t.publish.price }}</span>
          <input v-model="form.price" maxlength="24" :placeholder="t.publish.pricePh" />
        </label>
        <label class="fld">
          <span>{{ t.publish.tags }}</span>
          <input v-model="form.tags" maxlength="120" :placeholder="t.publish.tagsPh" />
        </label>
        <label class="fld">
          <span>{{ t.publish.expires }}</span>
          <select v-model.number="form.ttlH">
            <option :value="1">{{ t.publish.ttl1 }}</option>
            <option :value="6">{{ t.publish.ttl6 }}</option>
            <option :value="24">{{ t.publish.ttl24 }}</option>
          </select>
        </label>
        <p class="muted tiny">{{ t.publish.note }}</p>
        <div class="sheetBtns">
          <button class="btn ghost" @click="showPublish = false">{{ t.publish.cancel }}</button>
          <button class="btn primary" :disabled="publishing" @click="doPublish">{{ publishing ? t.publish.submitting : t.publish.submit }}</button>
        </div>
      </div>
    </div>

    <!-- modal contactar -->
    <div v-if="contactTarget" class="modal" @click.self="contactTarget = null">
      <div class="sheet">
        <h3>{{ t.contact.heading }}</h3>
        <p class="muted small">{{ t.contact.about }} <strong>{{ contactTarget.payload?.title }}</strong></p>

        <!-- Perfil + reputación del vendedor (y calificarlo) — tarjeta compartida -->
        <dotrino-profile
          :ref="bindProfile"
          mode="edit"
          :pubkey="contactTarget.publickey"
          :name="t.contact.seller"
          :lang.attr="lang"
          @cc-profile-rate="onProfileRate"
        ></dotrino-profile>

        <label class="fld">
          <span>{{ t.contact.message }}</span>
          <input v-model="contactText" maxlength="280" />
        </label>
        <p class="muted tiny">{{ t.contact.note }}</p>

        <div class="sheetBtns">
          <button class="btn ghost" @click="contactTarget = null">{{ t.contact.close }}</button>
          <button class="btn primary" :disabled="sending || !contactText.trim()" @click="sendContact">{{ sending ? t.contact.sending : t.contact.send }}</button>
        </div>
      </div>
    </div>

    <div v-if="toast" class="toast">{{ toast }}</div>
  </div>
</template>

<style scoped>
.app { min-height: 100%; display: flex; flex-direction: column; padding-bottom: env(safe-area-inset-bottom); }

.tagSearch { width: 100%; }

/* El <dotrino-topbar> trae la barra; acá solo el tema de la app y el sticky
   (el .bar del componente no lo es). */
.topbar {
  position: sticky; top: 0; z-index: 5;
}
.topbar::part(brand-name) { font-weight: 800; font-size: 1.1rem; }
/* Botón de perfil: circular ghost, como el resto de controles de la app. */
.topbar::part(profile) { width: 34px; height: 34px; background: var(--panel2); color: var(--text); }
/* "Instalar App": Web Component compartido con el look del antiguo botón ghost small. */
.cc-install {
  flex-shrink: 0;
  --cc-install-color: var(--text);
  --cc-install-radius: 999px;
  --cc-install-gap: 6px;
  --cc-install-icon: 15px;
  --cc-install-font-size: .85rem;
  --cc-install-bg-hover: var(--panel2);
  --cc-install-accent: var(--accent);
}
.cc-install::part(button) {
  padding: .4rem .6rem;
  border: 1px solid var(--line);
  background: transparent;
  font-weight: 600;
}
.main { flex: 1; width: 100%; max-width: 680px; margin: 0 auto; padding: .8rem; }

.banner { padding: .6rem .8rem; border-radius: .6rem; margin: .4rem 0; display: flex; gap: .6rem; align-items: center; }
.banner.err { background: var(--dt-error-soft); color: var(--dt-error-ink); border: 1px solid var(--dt-error); }

.controls { display: flex; flex-direction: column; gap: .6rem; margin: .4rem 0 .8rem; }
.chips { display: flex; gap: .4rem; flex-wrap: wrap; }
.chip {
  border: 1px solid var(--line); background: var(--panel2); color: var(--text);
  padding: .4rem .7rem; border-radius: 999px; font-weight: 600; font-size: .9rem;
}
.chip.on { background: var(--accent); color: var(--accent-ink); border-color: transparent; }
.radius { display: flex; align-items: center; gap: .6rem; }
.radius input[type=range] { flex: 1; accent-color: var(--accent); }

.radarWrap { position: relative; width: min(78vw, 360px); margin: .4rem auto 1rem; aspect-ratio: 1; }
.radar { width: 100%; height: 100%; background: radial-gradient(circle at center, var(--dt-surface), var(--dt-surface-3) 70%); border-radius: 50%; border: 1px solid var(--line); color: var(--accent); }
.radarHint, .radarScale { position: absolute; left: 50%; transform: translateX(-50%); color: var(--muted); font-size: .85rem; }
.radarHint { top: 50%; transform: translate(-50%, -50%); }
.radarScale { bottom: 6px; font-size: .75rem; }

.myPin { display: flex; align-items: center; gap: .5rem; background: var(--panel); border: 1px solid var(--accent); border-radius: .7rem; padding: .5rem .7rem; margin-bottom: .8rem; }
.myTitle { font-weight: 600; }
.myPin .ttl { margin-left: auto; font-size: .8rem; }

.listHead { display: flex; align-items: center; justify-content: space-between; margin: .4rem 0; }
.listHead h2 { font-size: 1rem; margin: 0; }

.list { list-style: none; padding: 0; margin: 0; display: flex; flex-direction: column; gap: .5rem; }
.card { display: flex; align-items: center; gap: .6rem; background: var(--panel); border: 1px solid var(--line); border-radius: .7rem; padding: .6rem .7rem; }
.cardBody { flex: 1; min-width: 0; }
.cardTitle { font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cardMeta { display: flex; gap: .6rem; font-size: .85rem; margin-top: .15rem; }
.price { color: var(--sell); font-weight: 700; }
.empty { color: var(--muted); text-align: center; padding: 1.2rem; }

.badge { font-size: .68rem; font-weight: 800; color: #04140f; padding: .2rem .45rem; border-radius: .4rem; text-transform: uppercase; letter-spacing: .03em; }

.muted { color: var(--muted); }
.small { font-size: .85rem; padding: .4rem .6rem; }
.tiny { font-size: .75rem; }

.fab {
  position: fixed; right: 1rem; bottom: calc(1rem + env(safe-area-inset-bottom));
  width: 56px; height: 56px; border-radius: 50%; background: var(--accent); color: var(--accent-ink);
  font-size: 2rem; font-weight: 700; line-height: 1; box-shadow: 0 8px 24px rgba(0,0,0,.5); z-index: 6;
}
.fab:disabled { opacity: .5; }

.modal { position: fixed; inset: 0; background: rgba(0,0,0,.55); display: flex; align-items: flex-end; justify-content: center; z-index: 20; }
.sheet { background: var(--panel); border: 1px solid var(--line); border-radius: 1rem 1rem 0 0; padding: 1rem; width: 100%; max-width: 680px; padding-bottom: calc(1rem + env(safe-area-inset-bottom)); }
.sheet h3 { margin: 0 0 .8rem; }
.kindPick { display: flex; gap: .4rem; margin-bottom: .8rem; }
.fld { display: block; margin-bottom: .7rem; }
.fld span { display: block; font-size: .8rem; color: var(--muted); margin-bottom: .25rem; }
.sheetBtns { display: flex; gap: .6rem; justify-content: flex-end; margin-top: .6rem; }

.toast { position: fixed; left: 50%; bottom: calc(5rem + env(safe-area-inset-bottom)); transform: translateX(-50%); background: var(--panel2); border: 1px solid var(--line); padding: .6rem 1rem; border-radius: .8rem; z-index: 30; box-shadow: 0 6px 20px rgba(0,0,0,.5); }
</style>
