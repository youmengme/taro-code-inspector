const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')
const { components } = require('../components')

function loadPlugin(env, options) {
  const previous = { NODE_ENV: process.env.NODE_ENV, TARO_ENV: process.env.TARO_ENV }
  Object.assign(process.env, env)
  delete require.cache[require.resolve('../index')]
  const plugin = require('../index')
  const hooks = {}
  const babelOptions = { plugins: [] }
  const ctx = {
    modifyWebpackChain(fn) { hooks.webpack = fn },
    registerMethod({ name, fn }) { hooks[name] = fn },
  }
  plugin(ctx, options)
  if (hooks.webpack) {
    const use = { tap(fn) { Object.assign(babelOptions, fn(babelOptions)) } }
    const rule = { uses: { has: (name) => name === 'babelLoader' }, use: () => use }
    const chain = { module: { rules: { has: (name) => name === 'script' }, rule: () => rule } }
    hooks.webpack({ chain })
  }
  const merged = []
  const platform = { template: { mergeComponents(ctxArg, map) { merged.push([ctxArg, map]) } }, runtimePath: [] }
  if (hooks.onSetupClose) hooks.onSetupClose(platform)
  if (previous.NODE_ENV === undefined) delete process.env.NODE_ENV
  else process.env.NODE_ENV = previous.NODE_ENV
  if (previous.TARO_ENV === undefined) delete process.env.TARO_ENV
  else process.env.TARO_ENV = previous.TARO_ENV
  return { hooks, babelOptions, merged, platform }
}

test('development weapp connects Babel, template and runtime', () => {
  const result = loadPlugin({ NODE_ENV: 'development', TARO_ENV: 'weapp' })
  assert.equal(result.babelOptions.plugins.length, 1)
  assert.deepEqual(result.merged[0][1], components)
  assert.equal(result.platform.runtimePath[0], require.resolve('../runtime'))
})

test('default production and explicit disable have zero wiring', () => {
  assert.deepEqual(Object.keys(loadPlugin({ NODE_ENV: 'production', TARO_ENV: 'weapp' }).hooks), [])
  assert.deepEqual(Object.keys(loadPlugin({ NODE_ENV: 'development', TARO_ENV: 'weapp' }, { enable: false }).hooks), [])
})

test('enable overrides environment but never platform restriction', () => {
  assert.ok(loadPlugin({ NODE_ENV: 'production', TARO_ENV: 'weapp' }, { enable: true }).hooks.onSetupClose)
  assert.deepEqual(Object.keys(loadPlugin({ NODE_ENV: 'development', TARO_ENV: 'h5' }, { enable: true }).hooks), [])
})

test('runtime only merges the shared fixed component manifest', () => {
  const source = require('node:fs').readFileSync(path.resolve(__dirname, '../runtime.js'), 'utf8')
  assert.match(source, /mergeInternalComponents\(components\)/)
  assert.doesNotMatch(source, /mergeReconciler|modifyHydrateData|pure-view|runtime-config/)
})
