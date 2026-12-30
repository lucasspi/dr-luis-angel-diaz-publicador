const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { EventEmitter } = require('node:events')
const ts = require('typescript')
const vm = require('node:vm')

const RETIRADO = `ERROR: {"type":"error","status":400,"error":{"type":"invalid_request_error","message":"The 'gpt-5.6-terra' model is not supported when using Codex with a ChatGPT account.","code":"model_not_found","subreason":"model_not_in_accessible_catalog"}}`
const RETIRADO_CLI_NUEVO = `ERROR: The 'gpt-5.6-terra' model is not supported when using Codex with a ChatGPT account.`
const CLI_VIEJO = `ERROR: The 'gpt-6.1-terra' model requires a newer version of Codex.`

// Carga codexFormat.ts con un codex falso: `responder(args)` devuelve el stderr
// del fallo, o null si esa llamada sale bien.
function cargar(responder) {
  const llamadas = []
  const spawn = (_cmd, args, { cwd }) => {
    llamadas.push(args.includes('--ignore-user-config') ? 'recomendado' : args.includes('--model') ? args[args.indexOf('--model') + 1] : 'config')
    const child = new EventEmitter()
    child.stderr = new EventEmitter()
    const fallo = responder(llamadas.at(-1))
    if (!fallo) fs.writeFileSync(path.join(cwd, 'output.json'), JSON.stringify({ titulo: 'Oración', descripcion: 'd', image_prompt: 'p' }))
    setImmediate(() => {
      if (fallo) child.stderr.emit('data', Buffer.from(fallo))
      child.emit('close', fallo ? 1 : 0)
    })
    return child
  }
  const exports = {}
  const source = fs.readFileSync(path.join(__dirname, '../src/main/lib/codexFormat.ts'), 'utf8')
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText
  vm.runInNewContext(js, { exports, process, Error, console: { error() {} }, require: name => (name === 'node:child_process' ? { spawn } : require(name)) })
  return { titular: () => exports.titularOracionConCodex('texto'), llamadas }
}

test('con un modelo vigente llama a codex una sola vez, sin elegir modelo', async () => {
  const { titular, llamadas } = cargar(() => null)
  assert.equal((await titular()).titulo, 'Oración')
  assert.deepEqual(llamadas, ['config'])
})

for (const [nombre, stderr] of [['actual', RETIRADO], ['nuevo', RETIRADO_CLI_NUEVO]]) {
  test(`modelo retirado (mensaje del CLI ${nombre}): usa el sustituto y lo recuerda`, async () => {
    const { titular, llamadas } = cargar(m => (m === 'config' ? stderr : null))
    await titular()
    await titular()
    assert.deepEqual(llamadas, ['config', 'gpt-6.1-terra', 'gpt-6.1-terra'])
  })
}

test('si el sustituto tampoco sirve, deja que Codex elija', async () => {
  const { titular, llamadas } = cargar(m => (m === 'config' ? RETIRADO : m === 'gpt-6.1-terra' ? CLI_VIEJO : null))
  await titular()
  assert.deepEqual(llamadas, ['config', 'gpt-6.1-terra', 'recomendado'])
})

test('sin ningún modelo disponible, avisa que hay que actualizar Codex', async () => {
  const { titular } = cargar(() => RETIRADO)
  await assert.rejects(titular(), /Hay que actualizar Codex/)
})

test('otros errores no se reintentan', async () => {
  const { titular, llamadas } = cargar(() => 'usage limit reached')
  await assert.rejects(titular(), /límite de uso/)
  assert.deepEqual(llamadas, ['config'])
})
