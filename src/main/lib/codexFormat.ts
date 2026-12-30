import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import path from 'node:path'

/** La misma reflexión en portugués de Brasil: solo lo que cambia de idioma.
 *  Fecha, tema, imagen y slug son los del español (ver writePost.ts). */
export interface ReflexionPt {
  titulo: string
  versiculo: string
  resumen: string
  cuerpo_markdown: string
}

export interface ReflexionFormateada {
  titulo: string
  versiculo: string
  resumen: string
  slug: string
  cuerpo_markdown: string
  image_prompt: string
  pt: ReflexionPt
  en: ReflexionPt
}

const CAMPOS_REQUERIDOS = ['titulo', 'resumen', 'slug', 'cuerpo_markdown', 'image_prompt'] as const
const CAMPOS_REQUERIDOS_PT = ['titulo', 'resumen', 'cuerpo_markdown'] as const

// Los Word originales numeran la serie ("Devocional 12: …"); en el sitio el
// título va directo, sin esa numeración (ver content/README.md del sitio).
// El prompt ya lo pide — esto es la red de seguridad por si el modelo la copia.
// Mantener en sincronía con scripts/publicar-lote.mjs.
const PREFIJO_SERIE = /^\s*(?:devocional(?:es)?|devoci[oó]n|reflexi[oó]n(?:es)?)\s*(?:n\.?\s*[ºo°]?\s*)?\d+\s*[:.\-–—]\s*/i
const PREFIJO_SERIE_SLUG = /^(?:devocionales?|devocion|reflexion(?:es)?)-(?:no?-)?\d+-/i

export function quitarPrefijoSerie(titulo: string): string {
  return titulo.replace(PREFIJO_SERIE, '').trim() || titulo.trim()
}

export function quitarPrefijoSerieDeSlug(slug: string): string {
  return slug.replace(PREFIJO_SERIE_SLUG, '') || slug
}

const OUTPUT_SCHEMA = {
  type: 'object',
  properties: {
    titulo: { type: 'string' },
    versiculo: { type: 'string' },
    resumen: { type: 'string' },
    slug: { type: 'string' },
    cuerpo_markdown: { type: 'string' },
    image_prompt: { type: 'string' },
    en: {
      type: 'object',
      properties: {
        titulo: { type: 'string' },
        versiculo: { type: 'string' },
        resumen: { type: 'string' },
        cuerpo_markdown: { type: 'string' }
      },
      required: ['titulo', 'versiculo', 'resumen', 'cuerpo_markdown'],
      additionalProperties: false
    },
    pt: {
      type: 'object',
      properties: {
        titulo: { type: 'string' },
        versiculo: { type: 'string' },
        resumen: { type: 'string' },
        cuerpo_markdown: { type: 'string' }
      },
      required: ['titulo', 'versiculo', 'resumen', 'cuerpo_markdown'],
      additionalProperties: false
    }
  },
  required: ['titulo', 'versiculo', 'resumen', 'slug', 'cuerpo_markdown', 'image_prompt', 'pt', 'en'],
  additionalProperties: false
}

const PROMPT = `Eres el asistente editorial del sitio de reflexiones del Dr. Luis Ángel Díaz.
Lee el archivo input.txt en este mismo directorio: es el texto en bruto de una reflexión que el Dr. Luis Ángel Díaz escribió (puede venir de un Word o PDF, con saltos de línea o formato irregular).

Tu tarea:
1. Reescribe el texto como una reflexión pulida en español, en Markdown (##, negritas, citas > donde tenga sentido). NO inventes hechos, versículos ni citas que no estén en el texto original — solo mejora redacción, ortografía y estructura.
2. Elige "versiculo" (la referencia bíblica principal, si el texto la menciona; si no hay ninguna referencia clara, usa un string vacío "").
3. Escribe un "resumen": una frase corta (menos de 160 caracteres) que resuma la reflexión.
4. Escribe un "titulo": corto, fiel al contenido, sin inventar promesas que el texto no hace. El título va directo, SIN prefijos de numeración o de serie: si el documento original se titula "Devocional 12: La integridad del líder" (o "Reflexión N.º 3 —", etc.), el titulo es solo "La integridad del líder". Ese número de serie no debe aparecer en titulo, slug ni cuerpo_markdown.
5. Genera un "slug": el título en minúsculas, sin tildes ni caracteres especiales, con guiones en vez de espacios (ej: "un-corazon-disponible").
6. Escribe un "image_prompt": descripción en inglés de una imagen 16:9 que acompañe la reflexión — tono de luz suave y esperanza, sin rostros reconocibles, sin texto en la imagen.
7. Escribe el objeto "pt": la MISMA reflexión en portugués de Brasil, con "titulo", "versiculo", "resumen" y "cuerpo_markdown". Es una traducción fiel del texto final en español que escribiste en el punto 1 — misma estructura, mismos encabezados, mismas citas, nada añadido ni quitado. Natural y cuidado, como lo escribiría un pastor brasileño; sin portuñol. Las citas bíblicas van con el texto de la Nova Versão Internacional (NVI) en portugués cuando lo conozcas con seguridad; si no, tradúcelas fielmente desde el español. La referencia ("versiculo") va con el nombre del libro en portugués (ej: "João 6:37", "Filipenses 4:6-7"); si en español quedó vacía, en portugués también. El "resumen" en portugués también tiene menos de 160 caracteres. El título en portugués tampoco lleva numeración de serie.

8. Escribe el objeto "en": la MISMA reflexión en inglés natural, con "titulo", "versiculo", "resumen" y "cuerpo_markdown". Traduce fielmente el texto final español completo: misma estructura, encabezados, citas y oración, sin añadir ni quitar contenido. Traduce las citas bíblicas desde el español sin atribuirlas a otra edición de la Biblia. Usa los nombres ingleses de los libros bíblicos en "versiculo" y en el cuerpo. Si "versiculo" está vacío en español, también queda vacío en inglés. El resumen debe tener menos de 160 caracteres y el título no lleva numeración de serie.

Tu respuesta final (el último mensaje) debe ser únicamente el JSON con esos campos, siguiendo exactamente el schema dado. No crees ni escribas ningún archivo tú mismo: la respuesta se guarda sola en output.json.`

export async function formatearConCodex(textoBruto: string): Promise<ReflexionFormateada> {
  const scratchDir = await mkdtemp(path.join(tmpdir(), 'dr-luis-publicador-'))
  try {
    await writeFile(path.join(scratchDir, 'input.txt'), textoBruto, 'utf-8')
    await writeFile(path.join(scratchDir, 'schema.json'), JSON.stringify(OUTPUT_SCHEMA, null, 2), 'utf-8')

    await runCodex(scratchDir, PROMPT)

    const raw = await readFile(path.join(scratchDir, 'output.json'), 'utf-8')
    const parsed = JSON.parse(raw) as ReflexionFormateada

    for (const campo of CAMPOS_REQUERIDOS) {
      if (!parsed[campo]) {
        throw new Error(`Codex no completó el campo "${campo}". Intenta de nuevo.`)
      }
    }

    if (parsed.cuerpo_markdown.length < 200) {
      throw new Error('La reflexión generada quedó demasiado corta — parece una respuesta incompleta. Intenta de nuevo.')
    }

    for (const idioma of ['pt', 'en'] as const) {
      const traduccion = parsed[idioma]
      if (!traduccion || typeof traduccion !== 'object') {
        throw new Error(`Codex no completó la versión "${idioma}". Intenta de nuevo.`)
      }
      for (const campo of CAMPOS_REQUERIDOS_PT) {
        if (typeof traduccion[campo] !== 'string' || !traduccion[campo].trim()) {
          throw new Error(`Codex no completó el campo "${idioma}.${campo}". Intenta de nuevo.`)
        }
      }
      if (traduccion.cuerpo_markdown.length < 200) {
        throw new Error(`La versión "${idioma}" quedó demasiado corta. Intenta de nuevo.`)
      }
      traduccion.titulo = quitarPrefijoSerie(traduccion.titulo)
      traduccion.versiculo = typeof traduccion.versiculo === 'string' ? traduccion.versiculo.trim() : ''
    }

    parsed.titulo = quitarPrefijoSerie(parsed.titulo)
    parsed.slug = quitarPrefijoSerieDeSlug(parsed.slug)

    return parsed
  } finally {
    await rm(scratchDir, { recursive: true, force: true })
  }
}

const SCHEMA_ORACION = {
  type: 'object',
  properties: { titulo: { type: 'string' }, descripcion: { type: 'string' }, image_prompt: { type: 'string' } },
  required: ['titulo', 'descripcion', 'image_prompt'],
  additionalProperties: false
}

const PROMPT_ORACION = `Eres el asistente editorial del sitio del Dr. Luis Ángel Díaz.
Lee el archivo input.txt en este mismo directorio: es la transcripción automática de una oración que el Dr. Luis grabó con su voz (puede tener errores de transcripción y ninguna puntuación fiable).

Tu tarea:
1. Escribe un "titulo" para la oración: corto (máximo 70 caracteres), en español, fiel a lo que se pide o agradece en la oración, sin comillas, sin numeración y sin inventar nada que la oración no diga. Ejemplos del tono: "Oración por la paz en el hogar", "Gracias por un nuevo día".
2. Escribe una "descripcion": una o dos frases (máximo 240 caracteres) que digan de qué trata la oración y para qué momento sirve, en tercera persona o de forma impersonal, sin repetir el título.
3. Escribe un "image_prompt": descripción en inglés de una imagen 16:9 que acompañe la oración — luz suave y esperanza, naturaleza o un interior sereno, sin rostros reconocibles, sin texto en la imagen.

Tu respuesta final (el último mensaje) debe ser únicamente el JSON con esos tres campos, siguiendo exactamente el schema dado. No crees ni escribas ningún archivo tú mismo: la respuesta se guarda sola en output.json.`

/** Título y descripción para una oración en audio a partir de su transcripción. */
export async function titularOracionConCodex(texto: string): Promise<{ titulo: string; descripcion: string; image_prompt: string }> {
  const scratchDir = await mkdtemp(path.join(tmpdir(), 'dr-luis-oracion-'))
  try {
    await writeFile(path.join(scratchDir, 'input.txt'), texto, 'utf-8')
    await writeFile(path.join(scratchDir, 'schema.json'), JSON.stringify(SCHEMA_ORACION, null, 2), 'utf-8')
    await runCodex(scratchDir, PROMPT_ORACION)
    const parsed = JSON.parse(await readFile(path.join(scratchDir, 'output.json'), 'utf-8')) as { titulo?: unknown; descripcion?: unknown; image_prompt?: unknown }
    const titulo = typeof parsed.titulo === 'string' ? quitarPrefijoSerie(parsed.titulo).replace(/^["“]|["”]$/g, '').slice(0, 120).trim() : ''
    const descripcion = typeof parsed.descripcion === 'string' ? parsed.descripcion.trim().slice(0, 2000) : ''
    const image_prompt = typeof parsed.image_prompt === 'string' ? parsed.image_prompt.trim().slice(0, 1000) : ''
    if (!titulo) throw new Error('Codex no propuso un título.')
    return { titulo, descripcion, image_prompt }
  } finally {
    await rm(scratchDir, { recursive: true, force: true })
  }
}

// La app empaquetada hereda el PATH de launchd (/usr/bin:/bin:/usr/sbin:/sbin),
// donde codex nunca está — hay que buscarlo en sus ubicaciones habituales.
function resolverCodex(): string {
  const candidatos = [
    '/opt/homebrew/bin/codex',
    '/usr/local/bin/codex',
    path.join(homedir(), '.local', 'bin', 'codex')
  ]
  for (const ruta of candidatos) {
    try {
      accessSync(ruta, constants.X_OK)
      return ruta
    } catch {
      // sigue con el próximo candidato
    }
  }
  return 'codex'
}

// La app no elige modelo: vale el que tenga el Codex de este Mac
// (~/.codex/config.toml). Cuando OpenAI retira ese modelo, Codex responde 400 y
// no publica nada, así que se prueba en orden: lo configurado, el sustituto
// oficial de gpt-5.6-terra y, por último, el que Codex recomiende a la cuenta.
const OPCIONES_MODELO: readonly (readonly string[])[] = [
  [],
  ['--model', 'gpt-6.1-terra'],
  ['--ignore-user-config']
]

// Recuerda la opción que funcionó para no repetir el fallo en cada documento.
let opcionModelo = 0

class ModeloNoDisponibleError extends Error {}

function esModeloNoDisponible(stderr: string): boolean {
  return /model_not_found|model_not_in_accessible_catalog|model is not supported when using codex|requires a newer version of codex/i.test(stderr)
}

async function runCodex(cwd: string, prompt: string): Promise<void> {
  for (let i = opcionModelo; i < OPCIONES_MODELO.length; i++) {
    try {
      await ejecutarCodex(cwd, prompt, OPCIONES_MODELO[i])
      opcionModelo = i
      return
    } catch (e) {
      if (!(e instanceof ModeloNoDisponibleError)) throw e
      console.error('[codex] modelo no disponible', OPCIONES_MODELO[i], e.message)
    }
  }
  opcionModelo = 0
  throw new Error('El modelo de Codex configurado en este Mac ya no está disponible. Hay que actualizar Codex: contacta a Lucas.')
}

function ejecutarCodex(cwd: string, prompt: string, argsModelo: readonly string[]): Promise<void> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      resolverCodex(),
      [
        'exec',
        '--skip-git-repo-check',
        '--sandbox',
        'workspace-write',
        '--cd',
        cwd,
        '--output-schema',
        'schema.json',
        '-o',
        'output.json',
        ...argsModelo,
        prompt
      ],
      // stdin en 'ignore': con un pipe abierto, codex espera un EOF que nunca
      // llega ("Reading additional input from stdin...") y se cuelga para
      // siempre. stdout en 'ignore' porque nadie lo lee — un pipe lleno (64 KB)
      // también congelaría el proceso.
      { cwd, stdio: ['ignore', 'ignore', 'pipe'] }
    )

    let stderr = ''
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString()
    })

    child.on('error', (err) => {
      reject(new Error(`No se pudo ejecutar "codex". ¿Está instalado y en el PATH? (${err.message})`))
    })

    child.on('close', (code) => {
      if (code === 0) {
        resolvePromise()
        return
      }
      if (esModeloNoDisponible(stderr)) {
        reject(new ModeloNoDisponibleError(stderr.slice(-500)))
        return
      }
      const lower = stderr.toLowerCase()
      if (lower.includes('usage limit') || lower.includes('quota') || lower.includes('rate limit')) {
        reject(new Error('Se alcanzó el límite de uso de tu cuenta de ChatGPT. Intenta de nuevo más tarde.'))
        return
      }
      reject(new Error(`Codex falló (código ${code}): ${stderr.slice(-500)}`))
    })
  })
}
