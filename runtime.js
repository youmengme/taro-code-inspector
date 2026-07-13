/**
 * taro-code-inspector 的运行时腿(经 platform.runtimePath 注入进小程序 runtime)
 *
 * 1. mergeInternalComponents:与编译端 template.mergeComponents 合入同一份
 *    属性表(runtime-config.js 由 index.js 构建期生成)。属性压缩键(p0/p1...)
 *    按属性表顺序编号,编译端与运行端各自计算、必须一致 —— 缺这步会导致相关
 *    组件所有属性整体错位(如 Image src 失效、页面错乱)。
 * 2. modifyHydrateData:hydrate 首屏序列化会跳过所有 data-* props(只留在
 *    JS 层 dataset),在此补回视图层数据;该钩子执行在压缩键映射之前,值会
 *    自动映射到 i.pX。同时把 pure-view 升级为 static-view(无事件且除
 *    class/style/data-* 外无 props 的 View 走精简模板,不渲染任何枚举属性)。
 *    注意:modifyHydrateData 为 SINGLE 型钩子(后注册覆盖先注册),若宿主
 *    项目另有占用需自行合并逻辑。
 */
import { mergeReconciler, mergeInternalComponents } from '@tarojs/shared'
import { attrName, dataKey, components } from './runtime-config'

mergeInternalComponents(components)

mergeReconciler({
  modifyHydrateData(data, node) {
    const props = node && node.props
    const inspPath = props && props[attrName]
    if (inspPath) {
      data[dataKey] = inspPath
      if (data.nn === 'pure-view') {
        data.nn = 'static-view'
      }
    }
  },
})
