const path = require('path')
const { COMPONENT_NAMES } = require('./components')

const componentNames = new Set(COMPONENT_NAMES)

module.exports = function dataInspectBabelPlugin({ types: t }) {
  return {
    name: 'taro-code-inspector',
    visitor: {
      JSXOpeningElement(nodePath, state) {
        const { node } = nodePath
        if (!node.loc || !t.isJSXIdentifier(node.name)) return

        const elementName = node.name.name
        if (!componentNames.has(elementName)) return

        const exists = node.attributes.some(
          (attribute) => t.isJSXAttribute(attribute) && attribute.name.name === 'dataInspect'
        )
        if (exists) return

        const filename = state.file.opts.filename || ''
        if (!filename || filename.includes('node_modules')) return

        const cwd = state.file.opts.cwd || process.cwd()
        const relativePath = path.relative(cwd, filename).replace(/\\/g, '/').split(path.sep).join('/')
        node.attributes.push(
          t.jsxAttribute(
            t.jsxIdentifier('dataInspect'),
            t.stringLiteral(`${relativePath}:${node.loc.start.line}:${node.loc.start.column + 1}:${elementName}`)
          )
        )
      },
    },
  }
}
