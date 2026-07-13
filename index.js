/**
 * taro-code-inspector —— Taro 小程序源码定位插件
 *
 * 为每个 JSX 元素注入 attrName="相对路径:行:列:元素名"(格式与 code-inspector 一致),
 * 事件回调中 e.currentTarget.dataset 可取值,微信开发者工具 WXML 面板可见。
 *
 * 一个插件接完三条腿:
 * 1. babel 注入:modifyWebpackChain 里 tap script rule 的 babel-loader options,
 *    全平台生效(h5 是真实 DOM,仅此一腿即可用);
 * 2. 模板枚举:onSetupClose 里 platform.template.mergeComponents,
 *    让 WXML base 模板生成该属性的绑定;
 * 3. 运行时同步 + 补值:platform.runtimePath 注入 runtime 模块(Taro 官方
 *    运行时注入通道,@tarojs/plugin-inject 同款),内含:
 *    - mergeInternalComponents:与编译端合入同一份属性表 —— 属性压缩键
 *      (p0/p1...)按属性表顺序编号,编译端与运行端各自计算,两边必须一致,
 *      只合编译端会导致相关组件所有属性错位(如 Image src 失效);
 *    - modifyHydrateData 钩子:hydrate 首屏序列化会跳过所有 data-* props,
 *      在此补回视图层数据;并把 pure-view 升级为 static-view(纯容器 View
 *      的精简模板不渲染任何枚举属性)。
 *
 * 环境门禁内建:默认仅 NODE_ENV === 'development' 生效,生产构建三条腿均不接线,
 * 产物与未安装本插件时一致。
 *
 * options(全部可选):
 * - enable?: boolean        覆盖默认门禁(默认 NODE_ENV === 'development')
 * - attrName?: string       属性名,须以 data- 开头(默认 'data-insp-path';
 *                           注意 WXML 属性名大小写不敏感,驼峰命名在面板中显示为全小写)
 * - components?: string[]   WXML 模板枚举该属性的组件(默认见 DEFAULT_COMPONENTS;
 *                           其余组件不在面板显示,但 dataset 取值不受影响)
 * - skipElements?: string[] babel 跳过的 JSX 元素(默认 ['Fragment', 'Block'])
 */
const fs = require('fs')
const path = require('path')

const DEFAULT_ATTR_NAME = 'data-insp-path'
const DEFAULT_COMPONENTS = ['View', 'Text', 'Image', 'Button', 'ScrollView', 'Swiper']

function toCamelCase(str) {
  return str.replace(/-(\w)/g, (_, c) => (c ? c.toUpperCase() : ''))
}

module.exports = (ctx, options = {}) => {
  const enabled = typeof options.enable === 'boolean'
    ? options.enable
    : process.env.NODE_ENV === 'development'
  if (!enabled) return

  const attrName = options.attrName || DEFAULT_ATTR_NAME
  if (!/^data-/.test(attrName)) {
    throw new Error(`[taro-code-inspector] attrName 必须以 data- 开头,收到:${attrName}`)
  }

  // 腿 1:babel 属性注入(mini 与 h5 的 script rule / babelLoader 命名一致,
  // 均出自 webpack5-runner 的 WebpackModule.getScriptRule;babel-loader 的
  // options.plugins 与项目 babel.config.js 由 babel 合并,互不干扰)
  ctx.modifyWebpackChain(({ chain }) => {
    if (!chain.module.rules.has('script')) return
    const rule = chain.module.rule('script')
    if (!rule.uses.has('babelLoader')) return
    rule.use('babelLoader').tap((opts) => {
      const prev = opts || {}
      return {
        ...prev,
        plugins: [
          ...(prev.plugins || []),
          [
            require.resolve('./babel-plugin'),
            { attrName, skipElements: options.skipElements },
          ],
        ],
      }
    })
  })

  // 腿 2 + 腿 3:模板枚举 + 运行时同步(仅小程序平台;h5/rn 无 template,自动跳过)
  ctx.registerMethod({
    name: 'onSetupClose',
    fn(platform) {
      if (!platform || !platform.template) return

      const componentsMap = {}
      ;(options.components || DEFAULT_COMPONENTS).forEach((name) => {
        componentsMap[name] = { [attrName]: "''" }
      })

      // 编译端:合入模板属性表(生成 WXML 绑定 + 编译期压缩键)
      platform.template.mergeComponents(ctx, componentsMap)

      // 运行端:构建期生成 runtime-config.js,runtime 模块 import 后
      // mergeInternalComponents 合入同一份属性表(两侧合入顺序同由
      // onSetupClose 注册序驱动,天然一致)
      fs.writeFileSync(
        path.resolve(__dirname, './runtime-config.js'),
        '// 本文件在构建期由 taro-code-inspector/index.js 重新生成,勿手改\n'
          + `export const attrName = ${JSON.stringify(attrName)}\n`
          + `export const dataKey = ${JSON.stringify(toCamelCase(attrName))}\n`
          + `export const components = ${JSON.stringify(componentsMap)}\n`
      )

      const runtimePath = require.resolve('./runtime')
      if (Array.isArray(platform.runtimePath)) {
        platform.runtimePath.push(runtimePath)
      } else if (typeof platform.runtimePath === 'string') {
        platform.runtimePath = [platform.runtimePath, runtimePath]
      } else {
        platform.runtimePath = [runtimePath]
      }
    },
  })
}
