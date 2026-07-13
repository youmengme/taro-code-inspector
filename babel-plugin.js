/**
 * taro-code-inspector 的编译腿:babel 插件
 *
 * 为每个 JSX 元素注入 attrName="相对路径:行:列:元素名",
 * 格式与 code-inspector 保持一致(path:line:column:name)。
 * 由 index.js 通过 babel-loader options 挂载,环境门禁在插件入口,本文件不感知环境。
 *
 * options(state.opts):
 * - attrName?: string        属性名(默认 'data-insp-path')
 * - skipElements?: string[]  跳过的 JSX 元素名(默认 ['Fragment', 'Block'])
 */
const path = require('path')

const DEFAULT_ATTR_NAME = 'data-insp-path'
const DEFAULT_SKIP_ELEMENTS = ['Fragment', 'Block']

module.exports = function inspPathBabelPlugin({ types: t }) {
  return {
    name: 'taro-code-inspector',
    visitor: {
      JSXOpeningElement(nodePath, state) {
        const { node } = nodePath
        if (!node.loc) return

        const opts = state.opts || {}
        const attrName = opts.attrName || DEFAULT_ATTR_NAME
        const skipElements = new Set(opts.skipElements || DEFAULT_SKIP_ELEMENTS)

        // 元素名:View / Text / 自定义组件名;跳过 Fragment、Block、<></>
        let elName = ''
        if (t.isJSXIdentifier(node.name)) {
          elName = node.name.name
        } else if (t.isJSXMemberExpression(node.name)) {
          elName = node.name.property.name // 如 React.Fragment 取 Fragment
        }
        if (!elName || skipElements.has(elName)) return

        // 已有该属性(含上层组件透传场景)则跳过
        const exists = node.attributes.some(
          (attr) => t.isJSXAttribute(attr) && attr.name.name === attrName
        )
        if (exists) return

        const filename = state.file.opts.filename || ''
        if (!filename || filename.includes('node_modules')) return
        const rel = path.relative(state.cwd || process.cwd(), filename)

        node.attributes.push(
          t.jsxAttribute(
            t.jsxIdentifier(attrName),
            t.stringLiteral(
              `${rel}:${node.loc.start.line}:${node.loc.start.column + 1}:${elName}`
            )
          )
        )
      },
    },
  }
}
