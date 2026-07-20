const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const pkg = require('../package.json')

test('package publishes the fixed runtime files and pins Taro shared', () => {
  assert.deepEqual(pkg.files, ['index.js', 'babel-plugin.js', 'runtime.js', 'components.js'])
  assert.equal(pkg.peerDependencies['@tarojs/shared'], '3.6.29')
  assert.equal(pkg.scripts.test, 'node --test')
})

test('README only promises Taro 3.6.29 weapp WXML inspection', () => {
  const readme = fs.readFileSync(path.resolve(__dirname, '../README.md'), 'utf8')
  assert.match(readme, /dataInspect/)
  assert.match(readme, /data-inspect/)
  assert.match(readme, /Taro 3\.6\.29/)
  assert.match(readme, /微信小程序/)
  assert.doesNotMatch(readme, /data-insp-path|dataset|H5|attrName|长按|hover|IDE/)
})

test('npm tarball contains executable package and no runtime config', () => {
  const root = path.resolve(__dirname, '..')
  const output = JSON.parse(execFileSync('npm', ['pack', '--json'], { cwd: root, encoding: 'utf8' }))[0]
  const tarball = path.join(root, output.filename)
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'taro-code-inspector-package-'))
  try {
    execFileSync('tar', ['-xzf', tarball, '-C', fixture])
    const packed = path.join(fixture, 'package')
    for (const file of ['index.js', 'babel-plugin.js', 'runtime.js', 'components.js']) {
      assert.equal(fs.existsSync(path.join(packed, file)), true, file)
    }
    assert.equal(fs.existsSync(path.join(packed, 'runtime-config.js')), false)

    const plugin = require(packed)
    const hooks = []
    const previous = { NODE_ENV: process.env.NODE_ENV, TARO_ENV: process.env.TARO_ENV }
    process.env.NODE_ENV = 'development'
    process.env.TARO_ENV = 'weapp'
    plugin({
      modifyWebpackChain() { hooks.push('webpack') },
      registerMethod({ name }) { hooks.push(name) },
    })
    assert.deepEqual(hooks, ['webpack', 'onSetupClose'])
    if (previous.NODE_ENV === undefined) delete process.env.NODE_ENV
    else process.env.NODE_ENV = previous.NODE_ENV
    if (previous.TARO_ENV === undefined) delete process.env.TARO_ENV
    else process.env.TARO_ENV = previous.TARO_ENV
  } finally {
    fs.rmSync(fixture, { recursive: true, force: true })
    fs.rmSync(tarball, { force: true })
  }
})
