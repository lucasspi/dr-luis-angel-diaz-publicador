const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const ts = require('typescript')
const vm = require('node:vm')
const matter = require('gray-matter')
test('publication stores explicit email opt-in, defaulting to site-only', async () => {
  const source = await fs.readFile(path.join(__dirname, '../src/main/lib/writePost.ts'), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText
  const exports = {}; vm.runInNewContext(js, { exports, require })
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'drluis-opt-in-'))
  try {
    for (const [i, comunicar] of [undefined, false, true, 'true'].entries()) {
      const { mdPath } = await exports.escribirPost(root, { titulo: 'Prueba', fecha: '2026-09-07', temaId: 'fe', versiculo: '', resumen: 'Resumen', slug: `prueba-${i}`, cuerpo_markdown: 'Texto de prueba.', imagenRelativa: '', comunicar })
      const { data } = matter(await fs.readFile(mdPath, 'utf8'))
      assert.equal(data.publicado, true); assert.equal(data.comunicar, comunicar === true)
    }
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('the Portuguese version lands in posts/pt/ with the same name and only the fields that change language', async () => {
  const source = await fs.readFile(path.join(__dirname, '../src/main/lib/writePost.ts'), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText
  const exports = {}; vm.runInNewContext(js, { exports, require })
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'drluis-pt-'))
  try {
    const base = { titulo: 'Prueba', fecha: '2026-09-11', temaId: 'fe', versiculo: 'Juan 6:37', resumen: 'Resumen', cuerpo_markdown: 'Texto de prueba.', imagenRelativa: '/img/x.jpg', comunicar: true }
    const sinPt = await exports.escribirPost(root, { ...base, slug: 'solo-es' })
    assert.equal(sinPt.mdPathPt, null)
    assert.equal(sinPt.mdPathEn, null)

    const conPt = await exports.escribirPost(root, { ...base, slug: 'con-pt', pt: { titulo: 'Teste', versiculo: 'João 6:37', resumen: 'Resumo', cuerpo_markdown: 'Texto de teste.' } })
    assert.equal(conPt.mdPathPt, path.join(root, 'content', 'posts', 'pt', '2026-09-11-con-pt.md'))
    const { data, content } = matter(await fs.readFile(conPt.mdPathPt, 'utf8'))
    assert.deepEqual(data, { titulo: 'Teste', resumen: 'Resumo', versiculo: 'João 6:37' })
    assert.equal(content.trim(), 'Texto de teste.')
    // el español no cambia por tener hermana
    const es = matter(await fs.readFile(conPt.mdPath, 'utf8'))
    assert.equal(es.data.titulo, 'Prueba'); assert.equal(es.data.fecha, '2026-09-11'); assert.equal(es.data.comunicar, true)
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})

test('English-only and trilingual siblings preserve shared identity and email preference', async () => {
  const source = await fs.readFile(path.join(__dirname, '../src/main/lib/writePost.ts'), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, esModuleInterop: true } }).outputText
  const exports = {}; vm.runInNewContext(js, { exports, require })
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'drluis-en-'))
  try {
    const en = { titulo: 'Hope', resumen: 'There is hope.', versiculo: 'John 6:37', cuerpo_markdown: '## Hope\n\nA complete reflection.' }
    for (const pt of [undefined, { ...en, titulo: 'Esperança', versiculo: 'João 6:37' }]) {
      const slug = pt ? 'tres-idiomas' : 'es-en'
      const result = await exports.escribirPost(root, { titulo: 'Esperanza', fecha: '2026-09-13', temaId: 'fe', versiculo: 'Juan 6:37', resumen: 'Hay esperanza.', slug, cuerpo_markdown: 'Una reflexión.', imagenRelativa: '/img/esperanza.jpg', comunicar: false, en, pt })
      assert.equal(result.mdPathEn, path.join(root, 'content/posts/en', `2026-09-13-${slug}.md`))
      const english = matter(await fs.readFile(result.mdPathEn, 'utf8'))
      assert.deepEqual(english.data, { titulo: en.titulo, resumen: en.resumen, versiculo: en.versiculo })
      assert.equal(english.content.trim(), en.cuerpo_markdown)
      assert.equal(Boolean(result.mdPathPt), Boolean(pt))
      const original = matter(await fs.readFile(result.mdPath, 'utf8'))
      assert.equal(original.data.comunicar, false)
      assert.equal(original.data.fecha, '2026-09-13')
      assert.equal(original.data.imagen, '/img/esperanza.jpg')
    }
  } finally { await fs.rm(root, { recursive: true, force: true }) }
})
