const test = require('node:test')
const assert = require('node:assert/strict')
const plugin = require('../babel-plugin')

const t = {
  isJSXIdentifier: (node) => node?.type === 'JSXIdentifier',
  isJSXAttribute: (node) => node?.type === 'JSXAttribute',
  jsxIdentifier: (name) => ({ type: 'JSXIdentifier', name }),
  stringLiteral: (value) => ({ type: 'StringLiteral', value }),
  jsxAttribute: (name, value) => ({ type: 'JSXAttribute', name, value }),
}

function transform(name, options = {}) {
  const node = {
    name: typeof name === 'string' ? { type: 'JSXIdentifier', name } : name,
    attributes: options.attributes || [],
    loc: { start: { line: options.line || 3, column: options.column ?? 4 } },
  }
  plugin({ types: t }).visitor.JSXOpeningElement({ node }, {
    file: { opts: { filename: options.filename || '/repo/中文 目录/a_b.tsx', cwd: options.cwd || '/repo' } },
  })
  return node.attributes
}

test('injects fixed dataInspect with normalized relative source location', () => {
  for (const name of ['View', 'Text', 'Image']) {
    const [attribute] = transform(name)
    assert.equal(attribute.name.name, 'dataInspect')
    assert.equal(attribute.value.value, `中文 目录/a_b.tsx:3:5:${name}`)
  }
  const [attribute] = transform('View', { filename: 'C:\\repo\\src\\page.tsx', cwd: 'C:\\repo' })
  assert.equal(attribute.value.value.includes('\\'), false)
})

test('does not overwrite any explicit dataInspect form', () => {
  for (const value of [null, { type: 'StringLiteral', value: '' }, { type: 'JSXExpressionContainer' }]) {
    const existing = { type: 'JSXAttribute', name: { type: 'JSXIdentifier', name: 'dataInspect' }, value }
    assert.deepEqual(transform('View', { attributes: [existing] }), [existing])
  }
})

test('only handles manifest names written as simple JSX identifiers', () => {
  assert.equal(transform('CustomCard').length, 0)
  assert.equal(transform('Block').length, 0)
  assert.equal(transform({ type: 'JSXMemberExpression', property: { name: 'View' } }).length, 0)
  assert.equal(transform('AliasView').length, 0)
  assert.equal(transform('View').length, 1, 'same-named custom View is a documented limitation')
})

test('skips files from node_modules', () => {
  assert.equal(transform('View', { filename: '/repo/node_modules/pkg/a.tsx' }).length, 0)
})
