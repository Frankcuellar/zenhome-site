#!/xusr/bin/env node
/**
 * ZenHome Portfolio Builder
 *
 * Fetches projects from Sanity CMS and generates static HTML pages
 * for Cloudflare Pages deployment.
 *
 * Usage: node scripts/build.js
 *
 * Required env vars:
 *   SANITY_PROJECT_ID  - Your Sanity project ID
 *   SANITY_DATASET     - Dataset name (default: "production")
 *   SANITY_TOKEN       - Read token (optional for public datasets)
 */

const https = require('https')
const fs = require('fs')
const path = require('path')

// ─── Config ───
const PROJECT_ID = process.env.SANITY_PROJECT_ID
const DATASET = process.env.SANITY_DATASET || 'production'
const TOKEN = process.env.SANITY_TOKEN || ''
const OUTPUT_DIR = path.resolve(__dirname, 'proyectos')

if (!PROJECT_ID) {
  console.error('❌ Falta SANITY_PROJECT_ID. Configura tu archivo .env')
  process.exit(1)
}

// ─── Sanity API fetch ───
function sanityFetch(query) {
  return new Promise((resolve, reject) => {
    const encoded = encodeURIComponent(query)
    const url = `https://${PROJECT_ID}.api.sanity.io/v2024-01-01/data/query/${DATASET}?query=${encoded}`
    const options = {
      headers: TOKEN ? { Authorization: `Bearer ${TOKEN}` } : {},
    }
    https.get(url, options, (res) => {
      let data = ''
      res.on('data', (chunk) => (data += chunk))
      res.on('end', () => {
        try {
          const parsed = JSON.parse(data)
          if (parsed.error) {
            console.error('Sanity API error:', parsed.error)
            reject(new Error(parsed.error.description || parsed.error.type || 'Unknown Sanity error'))
            return
          }
          resolve(parsed.result || [])
        } catch (e) {
          console.error('Failed to parse Sanity response:', data.substring(0, 500))
          reject(e)
        }
      })
    }).on('error', reject)
  })
}

// ─── Image URL builder ───
function imageUrl(ref, width = 600) {
  if (!ref || !ref.asset || !ref.asset._ref) return ''
  // Convert sanity image ref to URL
  // Format: image-{id}-{dimensions}-{format}
  const parts = ref.asset._ref.replace('image-', '').split('-')
  const id = parts.slice(0, -2).join('-')
  const dimensions = parts[parts.length - 2]
  const format = parts[parts.length - 1]
  return `https://cdn.sanity.io/images/${PROJECT_ID}/${DATASET}/${id}-${dimensions}.${format}?w=${width}&auto=format`
}

// ─── Block content to HTML ───
function blocksToHtml(blocks) {
  if (!blocks || !Array.isArray(blocks)) return ''
  return blocks
    .map((block) => {
      if (block._type === 'block') {
        const text = (block.children || [])
          .map((child) => {
            let t = escapeHtml(child.text || '')
            if (child.marks && child.marks.includes('strong')) t = `<strong>${t}</strong>`
            if (child.marks && child.marks.includes('em')) t = `<em>${t}</em>`
            return t
          })
          .join('')
        if (block.style === 'h2') return `<h2>${text}</h2>`
        if (block.style === 'h3') return `<h3>${text}</h3>`
        if (block.listItem === 'bullet') return `<li>${text}</li>`
        return `<p>${text}</p>`
      }
      return ''
    })
    .join('\n')
}

function escapeHtml(str) {
    if (!str || typeof str !== 'string') return ''
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}

// ─── Category labels ───
const CATEGORY_LABELS = {
  cocina: 'Cocina Integral',
  closet: 'Clóset / Vestidor',
  interior: 'Diseño de Interiores',
  constructora: 'Constructoras',
}

const CATEGORY_TAGS = {
  cocina: 'COCINA INTEGRAL',
  closet: 'CLÓSET / VESTIDOR',
  interior: 'DISEÑO DE INTERIORES',
  constructora: 'CONSTRUCTORAS',
}

// ─── Tag display names (slug → pretty label with accents) ───
const SLUG_LABELS = {
  // Materials
  'granito-natural': 'Granito Natural',
  'mdf-blanco-mate': 'MDF Blanco Mate',
  'madera-encino': 'Madera de Encino',
  'cuarzo': 'Cuarzo',
  'cuarzo-blanco': 'Cuarzo Blanco',
  'cuarzo-negro': 'Cuarzo Negro',
  'marmol': 'Mármol',
  'acero-inoxidable': 'Acero Inoxidable',
  'melamina': 'Melamina',
  'laminado': 'Laminado',
  'madera-nogal': 'Madera de Nogal',
  'madera-parota': 'Madera de Parota',
  'vidrio-templado': 'Vidrio Templado',
  // Styles
  'moderno': 'Moderno',
  'moderno-calido': 'Moderno Cálido',
  'minimalista': 'Minimalista',
  'clasico': 'Clásico',
  'rustico': 'Rústico',
  'industrial': 'Industrial',
  'contemporaneo': 'Contemporáneo',
  // Zones
  'cumbres': 'Cumbres',
  'carretera-nacional': 'Carretera Nacional',
  'san-pedro': 'San Pedro',
  'apodaca': 'Apodaca',
  'santa-catarina': 'Santa Catarina',
  'guadalupe': 'Guadalupe',
  'escobedo': 'Escobedo',
  'centro': 'Centro',
  'valle': 'Valle',
  'sur': 'Sur de Monterrey',
}

/** Convert a slug to a display label: uses dictionary first, falls back to title case */
function prettyTag(slug) {
  if (!slug) return ''
  if (SLUG_LABELS[slug]) return SLUG_LABELS[slug]
  return slug.replace(/-/g, ' ').replace(/\b\w/g, c => c.toUpperCase())
}

// ─── SEO helpers ───
const CATEGORY_SEO = {
  cocina: { keyword: 'cocina integral', cta: 'Cotiza tu cocina integral', midCta: '¿Te imaginas tu cocina así?', closeCta: '¿Te gustaría una cocina así en tu hogar?' },
  closet: { keyword: 'clóset a medida', cta: 'Cotiza tu clóset', midCta: '¿Te imaginas tu vestidor así?', closeCta: '¿Te gustaría un vestidor así?' },
  interior: { keyword: 'diseño de interiores', cta: 'Cotiza tu proyecto', midCta: '¿Te imaginas tu espacio así?', closeCta: '¿Imaginas tu espacio con este nivel de diseño?' },
  constructora: { keyword: 'mobiliario para constructoras', cta: 'Cotiza tu proyecto', midCta: '¿Te imaginas un resultado así?', closeCta: '¿Listo para un resultado así en tu desarrollo?' },
}

// Extract city name from location string (e.g. "Samara Residencial, Apodaca, Nuevo León" → "Apodaca")
function extractCity(location) {
  if (!location) return ''
  // .filter(Boolean): una coma final ("Guadalupe, Nuevo Leon,") hacia que esto
  // viera 3 partes y derivara el ESTADO como municipio. El aviso del esquema
  // (schemaTypes/project.js, campo location) es espejo exacto de esta funcion.
  const parts = location.split(',').map(s => s.trim()).filter(Boolean)
  // If 3+ parts, second is likely city; if 2 parts, first is city; if 1 part, use it
  if (parts.length >= 3) return parts[1]
  if (parts.length === 2) return parts[0]
  return parts[0]
}

function generateSeoTitle(p) {
  const cat = CATEGORY_LABELS[p.category] || 'Proyecto'
  const materials = (p.materials || []).slice(0, 2).map(m => prettyTag(m)).join(' con ')
  const matText = materials ? ` de ${materials}` : ''
  const style = !materials && p.style ? ` ${prettyTag(p.style)}` : ''
  const city = extractCity(p.location) || 'Monterrey'
  return `${cat}${style}${matText} en ${city} | ZenHome Monterrey`
}

// Inserta un calificativo antes del sufijo de marca: "X | ZenHome" → "X — Colonia | ZenHome"
function insertTitleQualifier(title, qualifier) {
  const i = title.lastIndexOf(' | ')
  return i === -1 ? `${title} — ${qualifier}` : `${title.slice(0, i)} — ${qualifier}${title.slice(i)}`
}

// Un título AUTOGENERADO que choca con otro no debe detener la línea (paro 03→17-ago, PM-005):
// se desambigua solo con la colonia/zona real y se avisa. El hard-fail se reserva para
// dos `seoTitle` EXPLÍCITOS iguales, que sí son un error editorial que nadie más puede resolver.
function disambiguateSeoTitle(base, p, taken) {
  const parts = String(p.location || '').split(',').map((s) => s.trim()).filter(Boolean)
  for (const part of parts) {
    if (!base.toLowerCase().includes(part.toLowerCase())) {
      const candidate = insertTitleQualifier(base, part)
      if (!taken.has(candidate)) return candidate
    }
  }
  const slugWords = String(p.slug?.current || '')
    .split('-')
    .filter((w) => w.length > 3 && !base.toLowerCase().includes(w))
    .slice(0, 2)
    .join(' ')
  if (slugWords) {
    const candidate = insertTitleQualifier(base, slugWords)
    if (!taken.has(candidate)) return candidate
  }
  let n = 2
  while (taken.has(insertTitleQualifier(base, String(n)))) n++
  return insertTitleQualifier(base, String(n))
}

function generateSeoDescription(p) {
  const cat = CATEGORY_LABELS[p.category] || 'Proyecto'
  const materials = (p.materials || []).slice(0, 3).map(m => prettyTag(m)).join(', ')
  const matText = materials ? ` Acabados en ${materials}.` : ''
  const city = extractCity(p.location) || 'Monterrey'
  return `${cat} a medida en ${city}, N.L.${matText} Diseño, fotos y resultado final. +300 proyectos entregados en Monterrey.`
}

// WhatsApp SVG icon (reusable)
const WA_SVG = '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347z"/><path d="M12 0C5.373 0 0 5.373 0 12c0 2.625.846 5.059 2.284 7.034L.789 23.492a.5.5 0 00.611.611l4.458-1.495A11.943 11.943 0 0012 24c6.627 0 12-5.373 12-12S18.627 0 12 0zm0 22c-2.24 0-4.318-.726-6.003-1.956l-.42-.317-2.65.889.889-2.65-.317-.42A9.956 9.956 0 012 12C2 6.486 6.486 2 12 2s10 4.486 10 10-4.486 10-10 10z"/></svg>'

// ─── Format date ───
function formatDate(dateStr) {
  if (!dateStr) return ''
  const months = [
    'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
    'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
  ]
  const d = new Date(dateStr + 'T00:00:00')
  return `${months[d.getMonth()]} ${d.getFullYear()}`
}

// ─── Cabecera y pie compartidos: la portada es la fuente única ───
const PORTADA = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8')
function marco(nombre) {
  const m = PORTADA.match(new RegExp(`<!-- zh:${nombre} -->[\\s\\S]*?<!-- /zh:${nombre} -->`))
  if (!m) throw new Error(`index.html no tiene el bloque zh:${nombre}`)
  return m[0]
}

// ─── Templates ───
function projectCardHtml(p) {
  const img = imageUrl(p.heroImage, 600)
  const slug = p.slug?.current || ''
  return `
    <a href="/proyectos/${slug}/" class="project-card" data-category="${p.category || ''}">
      <img src="${img}" alt="${escapeHtml(p.title)}" class="project-card-img" loading="lazy"/>
      <div class="project-card-body">
        <span class="project-card-tag">${CATEGORY_TAGS[p.category] || ''}</span>
        <h2>${escapeHtml(p.title)}</h2>
        <p>${escapeHtml(p.description || '')}</p>
        <div class="project-card-meta">
          <span>${escapeHtml(p.location || '')}</span>
        </div>
        <div class="project-card-cta">Ver proyecto completo →</div>
      </div>
    </a>`
}

function projectPageHtml(p, relatedProjects) {
  const heroImg = imageUrl(p.heroImage, 1200)
  const slug = p.slug?.current || ''
  const dateStr = formatDate(p.deliveryDate)
  const tag = CATEGORY_TAGS[p.category] || ''
  const seo = CATEGORY_SEO[p.category] || CATEGORY_SEO.interior
  const catLabel = CATEGORY_LABELS[p.category] || 'Proyecto'

  // Dynamic SEO meta
  const seoTitle = escapeHtml(p.seoTitle || generateSeoTitle(p))
  const seoDesc = escapeHtml(p.seoDescription || generateSeoDescription(p))

  // Specs as grid cards
  const specsCards = (p.specs || [])
    .map((s) => `      <div class="spec-card"><span class="spec-label">${escapeHtml(s.label)}</span><span class="spec-value">${escapeHtml(s.value)}</span></div>`)
    .join('\n')

  // ── Galería v2: principal (hero) + "El resultado" (después) + "Antes y proceso" ──
  // La fase se infiere del caption. Si el Studio agrega el campo `phase` ('antes'|'proceso'|'despues'), se respeta.
  function classifyPhase(img) {
    const explicit = (img.phase || '').toString().toLowerCase()
    if (explicit === 'antes' || explicit === 'proceso' || explicit === 'despues') return explicit
    const c = img.caption || ''
    if (/proceso|instalaci|construcci|carpinter|estructura|montaje|demolici|obra negra|avance|durante|integramos/i.test(c)) return 'proceso'
    if (/antes|recibimos|recibi|encontramos|nos encontr|espacio libre|retirad|previo|original|as[ií] estaba|como estaba|rectificaci|primera visita|toma de medidas/i.test(c)) return 'antes'
    return 'despues'
  }
  const heroRef = p.heroImage && p.heroImage.asset && p.heroImage.asset._ref
  const galleryTagged = (p.gallery || []).map((img) => ({ ...img, _phase: classifyPhase(img) }))
  // Dedupe: si una foto de la galería ES el hero principal, no repetirla
  const galleryDedup = galleryTagged.filter((img) => !(heroRef && img.asset && img.asset._ref === heroRef))
  const despuesAll = galleryDedup.filter((img) => img._phase === 'despues')
  const antesImgs = galleryDedup
    .filter((img) => img._phase !== 'despues')
    .sort((a, b) => (a._phase === 'antes' ? 0 : 1) - (b._phase === 'antes' ? 0 : 1))

  // Imagen principal: hero del proyecto; si no hay, el primer "después"; si no, la primera disponible
  const principal = p.heroImage || despuesAll[0] || galleryDedup[0] || null
  const despuesGrid = despuesAll.filter((x) => x !== principal)
  const antesGrid = antesImgs.filter((x) => x !== principal)

  const hasGallery = !!principal
  // Orden del lightbox: principal → después → antes/proceso
  const lightboxImgs = [principal].concat(despuesGrid, antesGrid).filter(Boolean)
  const galleryFull = lightboxImgs.map((img) => imageUrl(img, 1400))

  const PHASE_BADGE = { antes: 'Antes', proceso: 'Proceso' }
  function gridFigure(img, lbIndex) {
    const alt = escapeHtml(img.caption || `${catLabel} - ${p.title}`)
    const badge = PHASE_BADGE[img._phase] ? `<span class="g-badge">${PHASE_BADGE[img._phase]}</span>` : ''
    return `        <figure class="g-cell">${badge}<button type="button" onclick="openLightbox(${lbIndex})"><img src="${imageUrl(img, 800)}" alt="${alt}" loading="lazy"/></button></figure>`
  }
  let _lbi = 1 // índice 0 = principal
  const despuesHtml = despuesGrid.map((img) => gridFigure(img, _lbi++)).join('\n')
  const antesHtml = antesGrid.map((img) => gridFigure(img, _lbi++)).join('\n')
  const nFotoTxt = (n) => `· ${n} ${n === 1 ? 'foto' : 'fotos'}`
  const principalAlt = escapeHtml((principal && principal.caption) || `${catLabel} terminada - ${p.title}`)
  const galleryHtml = hasGallery ? `
  ${lightboxImgs.length > 1 && p.heroImage ? '' : `<figure class="g-hero"><button type="button" onclick="openLightbox(0)"><img src="${imageUrl(principal, 1200)}" alt="${principalAlt}" loading="lazy"/></button></figure>`}
  ${despuesHtml ? `<div class="g-block-label">El resultado <span class="g-count">${nFotoTxt(despuesGrid.length)}</span></div>
  <div class="g-grid">
${despuesHtml}
  </div>` : ''}
  ${antesHtml ? `<div class="g-divider"></div>
  <div class="g-block-label">Antes y proceso <span class="g-count">${nFotoTxt(antesGrid.length)}</span></div>
  <p class="g-antes-note">Así recibimos el espacio y cómo lo fuimos transformando.</p>
  <div class="g-grid">
${antesHtml}
  </div>` : ''}` : ''

  // Video
  let videoSection = ''
  if (p.videoUrl) {
    const videoId = p.videoUrl.match(/(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)?.[1]
    if (videoId) {
      const videoIntro = `Recorre este proyecto en video y observa los detalles de acabados, materiales y funcionalidad.`
      videoSection = `
  <section class="section-video" id="video">
    <h2>Video del Proyecto</h2>
    <p class="video-intro">${videoIntro}</p>
    <div class="video-wrapper">
      <iframe src="https://www.youtube-nocookie.com/embed/${videoId}" title="Video de ${escapeHtml(catLabel)} en ${escapeHtml(p.location || 'Monterrey')} - ZenHome" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen loading="lazy"></iframe>
    </div>
  </section>`
    }
  }

  // Testimonial (visible en la página; NO va al JSON-LD: Google no acepta
  // "review" dentro de Article — causaba error de Review snippets en GSC)
  let testimonialSection = ''
  const SIN_FUENTE = [
    'cocina-integral-apodaca-confianza', // Venecia y Alejandro
    'cocina-integral-fabricada-en-juarez-n-l-cuando-el-problema-es-la-confianza', // Gabriela Martinez
    'cocina-integral-remodelacion-confianza', // Claudia Alvarado
    'disenamos-y-fabricamos-una-cocina-integral-elegante-calida-y-acogedora', // Sonia
  ]
  if (SIN_FUENTE.includes(p.slug?.current)) {
    // Reseñas generales de ZenHome en Google; no son del cliente de este proyecto
    testimonialSection = `
  <section class="section-testimonial opiniones">
    <h2>Opiniones de clientes de ZenHome</h2>
    <p>Reseñas generales en Google, de distintos clientes y proyectos.</p>
    <ul class="resenas" tabindex="0" aria-label="Reseñas de clientes; desliza para ver más">
<li><figure><span class="estrellas" role="img" aria-label="5 de 5 estrellas">★★★★★</span><blockquote>«Desde el primer momento, supimos que estábamos en buenas manos. Nos invitaron a sus instalaciones, y fue genial poder ver de cerca la calidad de sus productos y conocer al equipo. […]»</blockquote><figcaption><b>Nina R.</b> · Reseña en Google</figcaption></figure></li>
<li><figure><span class="estrellas" role="img" aria-label="5 de 5 estrellas">★★★★★</span><blockquote>«Excelente servicio por parte de ZenHome, en especial Mayra desde la primera cita me aconsejo muy bien sobre cómo aprovechar mi espacio al maximo y la cocina estuvo en tiempo y forma […]»</blockquote><figcaption><b>Sergio G.</b> · Reseña en Google</figcaption></figure></li>
<li><figure><span class="estrellas" role="img" aria-label="5 de 5 estrellas">★★★★★</span><blockquote>«Zen Home fue la mejor decisión que pudimos tomar. La atención al cliente es eficaz y precisa. Hay mucha flexibilidad en cuanto al diseño de tu cocina. Nos resolvieron todas nuestras dudas, actuaron en tiempo, y la verdad el resultado que nos dieron fue mayor que el esperado. […]»</blockquote><figcaption><b>Aidee A.</b> · Reseña en Google</figcaption></figure></li>
</ul>
  </section>`
  } else if (p.testimonial?.quote) {
    const rating = p.testimonial.rating || 5
    const stars = '\u2605'.repeat(rating) + '\u2606'.repeat(5 - rating)
    testimonialSection = `
  <section class="section-testimonial">
    <div class="testimonio">
      <div class="stars">${stars}</div>
      <blockquote>\u201C${escapeHtml(p.testimonial.quote)}\u201D</blockquote>
      <cite>\u2014 ${escapeHtml(p.testimonial.author || 'Cliente ZenHome')}</cite>
    </div>
  </section>`
  }

  // Solution
  const solutionHtml = blocksToHtml(p.solution)

  // Tags (materials, style, zone) — use prettyTag() for proper accents & casing.
  // Non-clickable <span> chips: no existen páginas /materiales/, /estilos/, /zonas/
  // todavía, así que enlazarlas generaba 404s internos. Mantenemos el texto (keywords)
  // sin crear enlaces rotos. Si algún día se crean esas landings, volver a <a href>.
  const materialTags = (p.materials || []).map((m) =>
    `<span class="seo-tag">${escapeHtml(prettyTag(m))}</span>`).join('')
  const styleTags = p.style
    ? `<span class="seo-tag">${escapeHtml(prettyTag(p.style))}</span>` : ''
  const zoneTags = p.zone
    ? `<span class="seo-tag">${escapeHtml(prettyTag(p.zone))}</span>` : ''
  const hasTags = materialTags || styleTags || zoneTags

  const tagsHtml = hasTags ? `<div class="tags-section">
    ${materialTags ? `<div class="tags-group"><div class="tags-group-label">Materiales</div>${materialTags}</div>` : ''}
    ${styleTags ? `<div class="tags-group"><div class="tags-group-label">Estilo</div>${styleTags}</div>` : ''}
    ${zoneTags ? `<div class="tags-group"><div class="tags-group-label">Zona</div>${zoneTags}</div>` : ''}
  </div>` : ''

  // Schema about entities
  const aboutEntities = [
    `{"@type": "Thing", "name": "${escapeHtml(catLabel)}"}`,
    ...(p.materials || []).slice(0, 2).map((m) => `{"@type": "Thing", "name": "${escapeHtml(prettyTag(m))}"}`),
    // El sufijo del estado solo se agrega si el propio `location` no lo trae ya:
    // varios documentos guardan "…, Nuevo León" completo y el schema emitía
    // "Nuevo León, Nuevo León" (detectado por el Custodio, ciclo 24-ago).
    p.location ? `{"@type": "Place", "name": "${escapeHtml(/nuevo\s*le[oó]n\s*$/i.test(p.location.trim()) ? p.location.trim() : p.location.trim() + ', Nuevo León')}"}` : '',
  ].filter(Boolean)

  // Related projects
  const relatedHtml = relatedProjects
    .map((r) => `
      <a href="/proyectos/${r.slug?.current || ''}/" class="related-card">
        <img src="${imageUrl(r.heroImage, 400)}" alt="${escapeHtml(r.title)}" loading="lazy"/>
        <div class="related-card-body">
          <span class="related-tag">${CATEGORY_TAGS[r.category] || ''}</span>
          <h3>${escapeHtml(r.title)}</h3>
          <p>${escapeHtml(r.location || '')}</p>
        </div>
      </a>`)
    .join('\n')

  // WA messages (different per CTA placement)
  const waHero = encodeURIComponent(`Hola ZenHome, vi el proyecto "${p.title}" y me interesa algo similar para mi espacio.`)
  const waMid = encodeURIComponent(`Hola ZenHome, me gustó la galería de "${p.title}". ¿Podrían cotizarme algo parecido?`)
  const waClose = encodeURIComponent(`Hola ZenHome, quiero una cotización para mi espacio. Vi su proyecto "${p.title}".`)

  // Money page link for this category
  const moneyPageLink = p.category === 'cocina'
    ? '<a href="/cocinas-integrales-monterrey/">Cocinas Integrales en Monterrey</a>'
    : p.category === 'closet'
    ? '<a href="/closets-monterrey/">Clósets y Vestidores</a>'
    : '<a href="/diseno-interiores-monterrey/">Diseño de Interiores</a>'

  return `<!DOCTYPE html>
<html lang="es-mx">
<head>
<meta charset="utf-8"/>
<script async src="https://www.googletagmanager.com/gtag/js?id=G-JSYYXX8Z2K"></script>
<script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());gtag('config','G-JSYYXX8Z2K');</script>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${seoTitle}</title>
<link rel="canonical" href="https://zenhome.com.mx/proyectos/${slug}/"/>
<meta name="description" content="${seoDesc}"/>
<meta property="og:title" content="${seoTitle}"/>
<meta property="og:description" content="${seoDesc}"/>
<meta property="og:type" content="article"/>
<meta property="og:url" content="https://zenhome.com.mx/proyectos/${slug}/"/>
<meta property="og:locale" content="es_MX"/>
<meta property="og:site_name" content="ZenHome"/>
<meta property="og:image" content="${heroImg}"/>
<meta property="og:image:width" content="1200"/>
<meta property="og:image:height" content="630"/>
<meta name="twitter:card" content="summary_large_image"/>
<meta name="robots" content="index, follow"/>
<link rel="icon" href="/favicon.ico" sizes="any"/>
<link rel="icon" href="/icon-192.png" sizes="192x192" type="image/png"/>
<link rel="apple-touch-icon" href="/icon-192.png"/>
<link rel="preconnect" href="https://fonts.googleapis.com"/>
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin/>
<link href="https://fonts.googleapis.com/css2?family=Nunito+Sans:wght@400;500;600&display=swap" rel="stylesheet"/>
<link rel="stylesheet" href="/styles/zenhome.css?v=20261210"/>

<script type="application/ld+json">
{
  "@context": "https://schema.org",
  "@type": "Article",
  "headline": "${escapeHtml(p.title)}",
  "description": "${seoDesc}",
  "image": ["${heroImg}"],
  "author": {"@type": "Organization", "name": "ZenHome", "url": "https://zenhome.com.mx"},
  "publisher": {"@type": "Organization", "name": "ZenHome", "url": "https://zenhome.com.mx"},
  "datePublished": "${p.deliveryDate || ''}",
  "mainEntityOfPage": "https://zenhome.com.mx/proyectos/${slug}/",
  "about": [${aboutEntities.join(', ')}],
  "breadcrumb": {
    "@type": "BreadcrumbList",
    "itemListElement": [
      {"@type": "ListItem", "position": 1, "name": "Inicio", "item": "https://zenhome.com.mx/"},
      {"@type": "ListItem", "position": 2, "name": "Proyectos", "item": "https://zenhome.com.mx/proyectos/"},
      {"@type": "ListItem", "position": 3, "name": "${escapeHtml(p.title)}"}
    ]
  }
}
</script>

</head>
<body>

${marco('cabecera')}
<main id="contenido">
<nav class="migas migas--noche" aria-label="Ruta de navegación">
  <a href="/">Inicio</a> &rsaquo; <a href="/proyectos/">Proyectos</a> &rsaquo; <strong>${escapeHtml(p.title)}</strong>
</nav>

<article class="obra">
  <header class="obra__cab">
    <div>
      <p class="obra__tipo">${tag}</p>
      <h1>${escapeHtml(p.title)}</h1>
      <p class="obra__meta">${[p.location && escapeHtml(p.location), dateStr, p.duration && escapeHtml(p.duration)].filter(Boolean).map((x) => `<span>${x}</span>`).join('')}</p>
    </div>
    <div>
      ${p.description ? `<p class="obra__desc">${escapeHtml(p.description)}</p>` : ''}
      <a href="https://wa.me/528115269496?text=${waHero}" class="hero-cta" target="_blank" rel="noopener"
         onclick="gtag('event','whatsapp_click',{event_category:'conversion',event_label:'hero_cta_${slug}'});">
        ${WA_SVG} ${escapeHtml(seo.cta)}
      </a>
    </div>
  </header>
  <figure class="obra__foto"><img src="${heroImg}" alt="${escapeHtml(p.title)} - ${escapeHtml(catLabel)} en ${escapeHtml(p.location || 'Monterrey')}" width="1200" height="800" fetchpriority="high"/></figure>

  <div class="relato">
  ${p.challenge ? `<section class="relato__parte"><h2>El Reto</h2><div class="relato__texto"><p>${escapeHtml(p.challenge)}</p></div></section>` : ''}
  ${solutionHtml ? `<section class="relato__parte"><h2>Nuestra Solución</h2><div class="relato__texto">${solutionHtml}</div></section>` : ''}
  ${specsCards ? `<section class="relato__parte"><h2>Especificaciones del Proyecto</h2><div>
    <div class="specs">
${specsCards}
    </div>
    ${tagsHtml}</div></section>` : tagsHtml}
  </div>

  ${hasGallery ? `<section class="obra__galeria">
  <h2>Galería del Proyecto</h2>
  <div class="gallery-v2">${galleryHtml}
  </div></section>` : ''}

  ${videoSection}

  ${hasGallery || videoSection ? `<div class="cta-mid">
    <h3>${escapeHtml(seo.midCta)}</h3>
    <a href="https://wa.me/528115269496?text=${waMid}" class="cta-wa-btn" target="_blank" rel="noopener"
       onclick="gtag('event','whatsapp_click',{event_category:'conversion',event_label:'mid_cta_${slug}'});">
      ${WA_SVG} Platícanos tu idea
    </a>
  </div>` : ''}

  ${p.result ? `<section class="relato__parte"><h2>El Resultado</h2><div class="relato__texto"><p>${escapeHtml(p.result)}</p></div></section>` : ''}

  ${testimonialSection}

  ${relatedHtml ? `<section class="related">
    <h2>Proyectos Relacionados</h2>
    <div class="related-grid">
${relatedHtml}
    </div>
  </section>` : '<div class="related"></div>'}
</article>

<section class="cierre"><div class="ancho">
  <h2>${escapeHtml(seo.closeCta || '¿Te gustaría un resultado similar?')}</h2>
  <p>Cada proyecto ZenHome se diseña a la medida de tu espacio, tu estilo y tu presupuesto.</p>
  <a href="https://wa.me/528115269496?text=${waClose}" class="boton" target="_blank" rel="noopener"
     onclick="gtag('event','whatsapp_click',{event_category:'conversion',event_label:'footer_cta_${slug}'});">
    ${WA_SVG} Quiero una cotización
  </a>
  <p class="nota">Respuesta en menos de 2 horas · Sin compromiso</p>
</div></section>

<!-- ── 14. Links Internos SEO ── -->
<div class="seo-links">
  <div class="seo-links__inner">
    ${moneyPageLink}
    <a href="/proyectos/">Ver todos los proyectos</a>
    <a href="/#servicios">Nuestros servicios</a>
    <a href="/#locaciones">Showrooms</a>
    <a href="https://wa.me/528115269496?text=Hola%20ZenHome%2C%20quiero%20agendar%20una%20cita." target="_blank" rel="noopener">Agendar cita</a>
  </div>
</div>

</main>
${marco('pie')}

<a class="wa-flotante" href="https://wa.me/528115269496?text=${waHero}" target="_blank" rel="noopener"
   onclick="gtag('event','whatsapp_click',{event_category:'conversion',event_label:'floating_wa_${slug}'});">${WA_SVG}Cotiza por WhatsApp</a>

${hasGallery ? `<!-- Lightbox -->
<div class="lightbox" id="lightbox" role="dialog" aria-modal="true" aria-label="Fotos del proyecto">
  <button class="lightbox-close" aria-label="Cerrar" onclick="closeLightbox()">&times;</button>
  <button class="lightbox-nav lightbox-prev" aria-label="Foto anterior" onclick="navLightbox(-1)">&#8249;</button>
  <img id="lightbox-img" src="" alt=""/>
  <button class="lightbox-nav lightbox-next" aria-label="Foto siguiente" onclick="navLightbox(1)">&#8250;</button>
</div>
<script>
  var lbImgs = ${JSON.stringify(galleryFull)};
  var lbIdx = 0, lbFoco = null;
  function openLightbox(i) { lbIdx = i; document.getElementById('lightbox-img').src = lbImgs[i]; lbFoco = document.activeElement; document.getElementById('lightbox').classList.add('active'); document.body.style.overflow='hidden'; document.querySelector('.lightbox-close').focus(); }
  function closeLightbox() { document.getElementById('lightbox').classList.remove('active'); document.body.style.overflow=''; if (lbFoco) lbFoco.focus(); }
  function navLightbox(d) { lbIdx = (lbIdx + d + lbImgs.length) % lbImgs.length; document.getElementById('lightbox-img').src = lbImgs[lbIdx]; }
  document.addEventListener('keydown', function(e) {
    if (!document.getElementById('lightbox').classList.contains('active')) return;
    if (e.key === 'Escape') closeLightbox();
    if (e.key === 'ArrowLeft') navLightbox(-1);
    if (e.key === 'ArrowRight') navLightbox(1);
  });
</script>` : ''}

<script>/* ZH medicion contacto v1 (2026-11-26): mide clics a WhatsApp y llamada en todas las paginas */
document.addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a||typeof gtag!=='function')return;var h=a.getAttribute('href')||'';var oc=a.getAttribute('onclick')||'';if(oc.indexOf('gtag(')>-1)return;var p=location.pathname;if(h.indexOf('wa.me/')>-1||h.indexOf('api.whatsapp.com')>-1){gtag('event','whatsapp_click',{event_category:'conversion',event_label:'auto_'+p,link_url:h.split('?')[0]});}else if(h.indexOf('tel:')===0){gtag('event','phone_click',{event_category:'conversion',event_label:'auto_'+p});}},true);
</script>
</body>
</html>`
}

// ─── Portfolio index page generator ───
function portfolioIndexHtml(projects) {
  const cards = projects.map(projectCardHtml).join('\n')

  // Read the current portfolio index as template base
  const templatePath = path.join(OUTPUT_DIR, 'index.html')
  if (fs.existsSync(templatePath)) {
    let template = fs.readFileSync(templatePath, 'utf-8')
    // Replace the grid contents between portfolio-grid markers
    const gridStart = template.indexOf('<div class="portfolio-grid" id="portfolio-grid">')
    const gridEnd = template.indexOf('</section>', gridStart)
    if (gridStart !== -1 && gridEnd !== -1) {
      const before = template.substring(0, gridStart)
      const after = template.substring(gridEnd)
      template = before + `<div class="portfolio-grid" id="portfolio-grid">\n${cards}\n  </div>\n` + after
      return template
    }
  }

  console.log('⚠️  No se encontró el template del portafolio. Usando los cards generados.')
  return null
}

// ─── Main build function ───
async function build() {
  console.log('🏗  ZenHome Portfolio Builder')
  console.log(`   Sanity: ${PROJECT_ID} / ${DATASET}`)
  console.log(`   Output: ${OUTPUT_DIR}\n`)

  // Normalize category to lowercase (defends against Sanity typos like "Cocinas" vs "cocina")
  function normalizeCategory(cat) {
    if (!cat) return ''
    const map = { cocinas: 'cocina', cocina: 'cocina', closet: 'closet', closets: 'closet', interior: 'interior', constructora: 'constructora' }
    return map[cat.toLowerCase()] || cat.toLowerCase()
  }

  // Fetch all published projects.
  // IMPORTANTE: !(_id in path("drafts.**")) excluye los borradores de Sanity.
  // Sin esto, un draft a medias (con published==true) se filtra al build y
  // genera un slug "duplicado" del documento publicado.
  const query = `*[_type == "project" && published == true && !(_id in path("drafts.**"))] | order(featured desc, deliveryDate desc) {
    _id, _updatedAt, title, slug, category, location, deliveryDate, duration,
    heroImage, description, challenge, solution, specs, gallery,
    videoUrl, testimonial, published, featured,
    materials, style, zone, result, seoTitle, seoDescription
  }`

  console.log('📡 Fetching projects from Sanity...')
  const projects = (await sanityFetch(query)) || []
  console.log(`   Found ${projects.length} published projects\n`)

  // Normalize categories
  projects.forEach((p) => { p.category = normalizeCategory(p.category) })

  // ──────────────────────────────────────────────────────────────────────
  //  VALIDACIÓN DE CALIDAD — HARD-FAIL (bloqueo total)
  //  Si CUALQUIER proyecto publicado tiene un dato inválido, el build se
  //  DETIENE y NO se despliega nada (process.exit 1 vía throw). Así, datos
  //  malos (slug de Facebook, título duplicado, campo faltante, imagen
  //  faltante) NO contaminan el sitio ni el sitemap en silencio. Se reportan
  //  TODOS los errores juntos para corregirlos de una sola pasada en Sanity.
  // ──────────────────────────────────────────────────────────────────────
  const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
  const errors = []
  const warnings = []
  const slugSeen = new Map()    // slug -> _id
  const titleSeen = new Map()   // título SEO final -> slug
  for (const p of projects) {
    const id = p._id || '(sin _id)'
    const label = p.title || id
    const s = p.slug?.current

    if (!s) { errors.push(`"${label}": falta el campo SLUG (_id: ${id})`); continue }
    if (!SLUG_RE.test(s)) {
      errors.push(`"${label}": SLUG inválido "${s}" — solo minúsculas, números y guiones (¿se pegó un link?) (_id: ${id})`)
    }
    if (slugSeen.has(s)) {
      errors.push(`SLUG duplicado "${s}" en 2 proyectos publicados (_id: ${id} y ${slugSeen.get(s)})`)
    } else {
      slugSeen.set(s, id)
    }
    if (!p.title || !String(p.title).trim()) {
      errors.push(`Proyecto sin TÍTULO (_id: ${id})`)
    }
    if (!p.heroImage) {
      errors.push(`"${label}": falta HEROIMAGE — la página y las cards quedarían rotas (_id: ${id})`)
    }
    // Título SEO único — evita que Google colapse páginas como duplicadas
    const explicitTitle = !!(p.seoTitle && p.seoTitle.trim())
    let finalTitle = explicitTitle ? p.seoTitle.trim() : generateSeoTitle(p)
    if (titleSeen.has(finalTitle)) {
      const prev = titleSeen.get(finalTitle)
      if (explicitTitle && prev.explicit) {
        // Dos títulos escritos a mano e idénticos: error editorial real, se detiene el build.
        errors.push(`TÍTULO SEO duplicado "${finalTitle}" — lo comparten "${s}" y "${prev.slug}". Ponle un seoTitle único en Sanity.`)
      } else {
        // Al menos uno es autogenerado: se desambigua y sigue. Nunca paramos el sitio por esto.
        const fixed = disambiguateSeoTitle(finalTitle, p, titleSeen)
        warnings.push(`Título SEO autogenerado duplicado con "${prev.slug}" — se desambiguó a "${fixed}". Ponle un seoTitle propio en Sanity a "${s}".`)
        finalTitle = fixed
        titleSeen.set(finalTitle, { slug: s, explicit: false })
      }
    } else {
      titleSeen.set(finalTitle, { slug: s, explicit: explicitTitle })
    }
    // La página y el sitemap usan este título ya resuelto (evita divergencia con la validación)
    p.seoTitle = finalTitle
    if (finalTitle.length > 65) {
      warnings.push(`Título largo (${finalTitle.length} car., Google lo trunca): ${s}`)
    }
  }

  if (warnings.length) {
    console.warn('\n⚠️  AVISOS (no bloquean el deploy):')
    warnings.forEach((w) => console.warn('   • ' + w))
  }

  if (errors.length) {
    console.error('\n🚫 BUILD DETENIDO — datos inválidos en proyectos publicados.')
    console.error('   No se desplegó nada. Corrige en Sanity Studio y vuelve a publicar:\n')
    errors.forEach((e) => console.error('   • ' + e))
    console.error(`\n   Total: ${errors.length} error(es). Al corregirlos, el deploy corre solo.\n`)
    throw new Error(`Validación de contenido falló: ${errors.length} error(es) en proyectos.`)
  }

  if (projects.length === 0) {
    console.log('⚠️  No hay proyectos publicados. Nada que generar.')
    return
  }
  console.log(`   ✅ Validación OK: ${projects.length} proyectos con slugs y títulos únicos.\n`)

  // ── Build the related-projects graph ──
  // Goal: every project must receive at least one inbound internal link. A project
  // with no internal links is discovered by Google via the sitemap only, which
  // delays or skips indexing ("Descubierta: actualmente sin indexar").
  const buildable = projects.filter((p) => p.slug?.current)
  const relatedMap = new Map() // _id -> array of related project objects

  // Phase 1 — relevance-based picks. Rotate the same-category window by index so
  // inbound links spread evenly instead of always landing on the first 3 projects.
  for (let i = 0; i < buildable.length; i++) {
    const project = buildable[i]
    const sameCategory = buildable
      .filter((p) => p._id !== project._id && p.category === project.category && p.heroImage)
    const start = sameCategory.length ? i % sameCategory.length : 0
    const rotatedSameCategory = [...sameCategory.slice(start), ...sameCategory.slice(0, start)]
    const othersFeatured = buildable
      .filter((p) => p._id !== project._id && p.category !== project.category && p.featured && p.heroImage)
    const othersRest = buildable
      .filter((p) => p._id !== project._id && p.category !== project.category && !p.featured && p.heroImage)
    relatedMap.set(project._id, [...rotatedSameCategory, ...othersFeatured, ...othersRest].slice(0, 3))
  }

  // Phase 2 — coverage pass. Any project with zero inbound links gets injected into
  // the most relevant host's related list (same category > same city > neighbor),
  // replacing its 3rd slot. Guarantees no orphans regardless of category size.
  const inbound = new Map(buildable.map((p) => [p._id, 0]))
  for (const list of relatedMap.values()) for (const r of list) inbound.set(r._id, (inbound.get(r._id) || 0) + 1)
  for (let i = 0; i < buildable.length; i++) {
    const orphan = buildable[i]
    if (inbound.get(orphan._id) > 0 || !orphan.heroImage) continue // skip no-hero (broken card)
    const host =
      buildable.find((p) => p._id !== orphan._id && p.category === orphan.category && !relatedMap.get(p._id).some((r) => r._id === orphan._id)) ||
      buildable.find((p) => p._id !== orphan._id && extractCity(p.location) === extractCity(orphan.location) && !relatedMap.get(p._id).some((r) => r._id === orphan._id)) ||
      buildable[(i + 1) % buildable.length]
    if (!host || host._id === orphan._id) continue
    const hostList = relatedMap.get(host._id)
    if (hostList.length >= 3) hostList[2] = orphan
    else hostList.push(orphan)
    inbound.set(orphan._id, 1)
  }

  // ── Generate individual project pages ──
  let generated = 0
  for (const project of buildable) {
    const slug = project.slug.current
    const html = projectPageHtml(project, relatedMap.get(project._id) || [])
    const dir = path.join(OUTPUT_DIR, slug)
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'index.html'), html, 'utf-8')
    generated++
    console.log(`   ✅ /proyectos/${slug}/`)
  }
  for (const project of projects) {
    if (!project.slug?.current) console.log(`⚠️  Skipping "${project.title}" - no slug`)
  }

  // Update portfolio index
  console.log('\n📋 Updating portfolio index...')
  const indexHtml = portfolioIndexHtml(projects)
  if (indexHtml) {
    fs.writeFileSync(path.join(OUTPUT_DIR, 'index.html'), indexHtml, 'utf-8')
    console.log('   ✅ /proyectos/')
  }

  // Generate sitemap.xml dynamically
  console.log('\n🗺  Generating sitemap.xml...')
  // Use Mexico City timezone to avoid UTC date being "tomorrow" when build runs at night CDT
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Monterrey' })
  const sitemapUrls = [
    { loc: 'https://zenhome.com.mx/', changefreq: 'weekly', priority: '1.0' },
    { loc: 'https://zenhome.com.mx/cocinas-integrales-monterrey/', changefreq: 'monthly', priority: '0.9' },
    { loc: 'https://zenhome.com.mx/closets-monterrey/', changefreq: 'monthly', priority: '0.9' },
    { loc: 'https://zenhome.com.mx/diseno-interiores-monterrey/', changefreq: 'monthly', priority: '0.9' },
    { loc: 'https://zenhome.com.mx/cocinas-integrales-apodaca/', changefreq: 'monthly', priority: '0.9' },
    { loc: 'https://zenhome.com.mx/cocinas-integrales-guadalupe/', changefreq: 'monthly', priority: '0.9' },
    { loc: 'https://zenhome.com.mx/servicios/', changefreq: 'monthly', priority: '0.7' },
    { loc: 'https://zenhome.com.mx/contacto/', changefreq: 'monthly', priority: '0.7' },
    { loc: 'https://zenhome.com.mx/proyectos/', changefreq: 'weekly', priority: '0.8' },
    { loc: 'https://zenhome.com.mx/cuanto-cuesta-cocina-integral-monterrey/', changefreq: 'monthly', priority: '0.8' },
    { loc: 'https://zenhome.com.mx/materiales-cocina-integral-monterrey/', changefreq: 'monthly', priority: '0.8' },
    { loc: 'https://zenhome.com.mx/sobre-nosotros/', changefreq: 'monthly', priority: '0.6' },
    { loc: 'https://zenhome.com.mx/blog/', changefreq: 'weekly', priority: '0.7' },
    { loc: 'https://zenhome.com.mx/blog/5-errores-remodelar-cocina', changefreq: 'monthly', priority: '0.7' },
    { loc: 'https://zenhome.com.mx/aviso-de-privacidad/', changefreq: 'yearly', priority: '0.3' },
  ]
  // lastmod real: la fecha que cada página fija trae en <!-- actualizado: AAAA-MM-DD -->. Sin marca, sin lastmod.
  for (const u of sitemapUrls) {
    const ruta = u.loc.replace('https://zenhome.com.mx/', '')
    const archivo = path.resolve(__dirname, ruta === '' || ruta.endsWith('/') ? `${ruta}index.html` : `${ruta}.html`)
    const marca = fs.existsSync(archivo) && fs.readFileSync(archivo, 'utf-8').match(/<!-- actualizado: (\d{4}-\d{2}-\d{2}) -->/)
    if (marca) u.lastmod = marca[1]
  }
  const seenSlugs = new Set()
  for (const project of projects) {
    const s = project.slug?.current
    if (!s || seenSlugs.has(s)) continue  // skip duplicates
    seenSlugs.add(s)
    let lastmod = new Date(project._updatedAt).toLocaleDateString('en-CA', { timeZone: 'America/Monterrey' })
    // Cap lastmod to today — no future dates in sitemap
    if (lastmod > today) lastmod = today
    sitemapUrls.push({
      loc: `https://zenhome.com.mx/proyectos/${s}/`,
      lastmod,
      changefreq: 'monthly',
      priority: project.featured ? '0.8' : '0.7',
    })
  }
  const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapUrls.map(u => `  <url>
    <loc>${u.loc}</loc>${u.lastmod ? `
    <lastmod>${u.lastmod}</lastmod>` : ''}
    <changefreq>${u.changefreq}</changefreq>
    <priority>${u.priority}</priority>
  </url>`).join('\n')}
</urlset>`
  const sitemapPath = path.resolve(__dirname, 'sitemap.xml')
  fs.writeFileSync(sitemapPath, sitemapXml, 'utf-8')
  console.log(`   ✅ sitemap.xml (${sitemapUrls.length} URLs)`)

  console.log(`\n🎉 Done! Generated ${generated} project pages.`)
  console.log('   Next: deploy zenhome-site/ to Cloudflare Pages')
}

build().catch((err) => {
  console.error('❌ Build failed:', err)
  process.exit(1)
})

