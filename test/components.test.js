const test = require('node:test')
const assert = require('node:assert/strict')
const { COMPONENT_NAMES, components } = require('../components')

test('publishes fixed weapp manifest and empty data-inspect mappings', () => {
  for (const name of ['View', 'Text', 'Image', 'Button', 'ScrollView', 'Swiper', 'Editor', 'PageContainer', 'NestedScrollBody']) {
    assert.ok(COMPONENT_NAMES.includes(name))
    assert.deepEqual(components[name], { 'data-inspect': '' })
    assert.equal(components[name]['data-inspect'], '')
  }
  for (const name of ['Block', 'Slot', 'SlotView', 'NativeSlot', 'Script']) {
    assert.equal(COMPONENT_NAMES.includes(name), false)
    assert.equal(Object.hasOwn(components, name), false)
  }
  assert.deepEqual(Object.keys(components), COMPONENT_NAMES)
})

test('manifest remains independent of runtime component mutations', () => {
  const before = Object.keys(components)
  components.View.extra = true
  assert.deepEqual(Object.keys(components), before)
  assert.equal(Object.hasOwn(components, 'NewRuntimeComponent'), false)
})
