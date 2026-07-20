# `data-inspect` 普通 Prop 中转方案设计

## 背景

当前 `taro-code-inspector` v0.1.0 使用真正的 `data-*` JSX prop 传递源码位置：

```tsx
<View data-insp-path="src/pages/index.tsx:12:5:View" />
```

Taro 小程序运行时的 `hydrate()` 会跳过所有以 `data-` 开头的 props，因此现有实现必须额外注入运行时代码：

- `modifyHydrateData` 把被过滤的值补回渲染数据；
- 遇到 `pure-view` 时升级为 `static-view`，使精简模板渲染枚举属性。

参考 `zev-zhao/taro-code-inspector` 的实现，可以通过“普通 JSX prop 传值，WXML 模板再输出为 `data-*` 属性”的方式避开上述两项补丁。

本次只保留“微信开发者工具 WXML 面板显示源码位置”的能力，不实现事件 dataset 读取、本地服务、长按、hover、点击打开 IDE等能力。

## 目标

1. Babel 给受支持的 Taro JSX 元素注入普通 prop `dataInspect`。
2. 小程序 WXML 中输出 `data-inspect="源码路径"`。
3. 微信开发者工具 WXML 面板可直接查看源码位置。
4. 删除 `modifyHydrateData` 和 `pure-view -> static-view` 运行时补丁。
5. 保留编译端与运行端组件属性表同步，避免 Taro 属性 alias 错位。
6. 默认仅 development 生效，production 构建零残留。
7. 用户只需在 Taro config 中注册一个插件。

## 非目标

本次明确不实现：

- 事件回调中的 `e.currentTarget.dataset.inspect`；
- 本地 HTTP 服务；
- 长按、点击或快捷键打开 IDE；
- hover 高亮；
- `launch-ide` 或编辑器探测；
- Vue SFC 模板转换；
- H5 DOM 属性输出；
- 自定义属性名；
- 动态扩展模板组件表。

### 为什么不承诺事件 dataset

Taro 只有在虚拟 Element 调用 `setAttribute('data-*', value)` 时才会写入 `element.dataset`。本方案的 JSX 中间 prop 是普通属性 `dataInspect`，不会写入虚拟 dataset。虽然最终 WXML 存在 `data-inspect`，TaroEvent 构造过程中仍会用虚拟 Element 的 dataset 覆盖原生事件 dataset，因此不能保证在 React 事件回调中读取到 `dataset.inspect`。

本插件的目标是开发者工具 WXML 面板源码定位，不依赖事件读取。

## 方案

采用固定的数据链路：

```text
JSX 普通 prop: dataInspect
        ↓
Taro hydrate 普通属性数据
        ↓
运行端 alias: dataInspect -> pN
        ↓
WXML 属性: data-inspect="{{i.pN}}"
```

Babel 输出示例：

```tsx
<View dataInspect="src/pages/index.tsx:12:5:View" />
```

组件属性映射：

```js
{
  View: {
    'data-inspect': 'i.dataInspect',
  },
}
```

`i.dataInspect` 是模板属性声明中的默认表达式。Taro 会根据组件属性表生成 alias，实际压缩后的 WXML 通常读取 `i.pN`，不能依赖最终产物保留 `i.dataInspect` 字面量。

## 为什么不再需要 hydrate 和 pure-view 补丁

### hydrate

Taro 的过滤条件是 prop 名以 `data-` 开头：

```text
data-inspect  -> 被过滤
dataInspect   -> 普通属性，不被过滤
```

因此 `dataInspect` 会正常进入 hydrate 数据，无需 `modifyHydrateData`。

### pure-view

Taro 判断 View 是否具有提取属性时，只排除 `class`、`style`、`id` 和真正的 `data-*` props。`dataInspect` 是普通属性，会让 `isHasExtractProp()` 返回 true，因此该 View 不会进入只渲染 class/style/id/data-sid 的 `pure-view` 模板。

本方案不需要注入 `onLongPress` 来间接阻止 pure-view，也不会改变业务事件冒泡行为。

## 架构

插件由四个静态模块组成：

```text
index.js
├─ development 环境门禁
├─ 注册 Babel 插件
├─ template.mergeComponents
└─ platform.runtimePath 注入 runtime.js

components.js
└─ 单一事实源：受支持组件名 + data-inspect → i.dataInspect 映射

babel-plugin.js
└─ 给受支持的 JSXOpeningElement 注入 dataInspect

runtime.js
└─ mergeInternalComponents(components)
```

不再构建期写入 `runtime-config.js`。编译端、Babel 端和运行端直接引用同一个静态 `components.js`，避免：

- 修改安装包目录；
- 只读 node_modules 写入失败；
- 并行构建互相覆盖配置；
- 编译端和运行端组件表不一致。

因为属性名和组件表固定，本期不需要动态生成配置文件。

## 模块职责

### `components.js`

使用 CommonJS 导出，供 Node 端插件入口、Babel 插件和 webpack runtime 同时消费：

```js
const COMPONENT_NAMES = [
  'View',
  'Text',
  'Image',
  // 其余 Taro 内置组件
]

const components = COMPONENT_NAMES.reduce((map, name) => {
  map[name] = {
    'data-inspect': 'i.dataInspect',
  }
  return map
}, {})

module.exports = {
  COMPONENT_NAMES,
  components,
}
```

组件名单参考 Taro 内置组件及已调研项目的完整名单。使用静态白名单的原因：

- 最终只有 Taro 内置组件对应基础 WXML 模板；
- 自定义 React 组件自身不会直接成为 WXML 节点；
- 自定义组件内部的 View/Text 等原生组件会分别被注入；
- 避免给全部业务组件添加无意义的未知 prop。

已使用别名导入的组件（例如 `View as TaroView`）本期不识别，作为已知限制记录。

### `index.js`

职责：

1. 统一环境门禁：
   - `options.enable` 为 boolean 时优先使用；
   - 否则默认 `NODE_ENV === 'development'`。
2. 通过 `modifyWebpackChain` 给 script rule 的 `babelLoader` 追加 Babel 插件。
3. 在 `onSetupClose` 中调用：

```js
platform.template.mergeComponents(ctx, components)
```

4. 通过 `platform.runtimePath` 注入 `runtime.js`。
5. H5/RN 等无 `platform.template` 的平台跳过模板和 runtime 接线。

不再包含：

- `attrName`；
- `components` 动态配置；
- `runtime-config.js` 写入；
- 本地服务或端口逻辑。

### `babel-plugin.js`

职责：

- 访问 `JSXOpeningElement`；
- 仅处理 `COMPONENT_NAMES` 中的简单 `JSXIdentifier`；
- 跳过 Fragment、Block、member expression、别名组件和自定义组件；
- 已有 `dataInspect` 时不覆盖；
- 跳过 `node_modules`；
- 注入：

```text
dataInspect="相对路径:行:列:元素名"
```

路径使用：

```js
path.relative(state.cwd || process.cwd(), filename)
```

列号使用：

```js
node.loc.start.column + 1
```

保留 `skipElements` 选项没有实际必要，因为白名单已经限定为 Taro 内置组件，因此本期一并删除，缩小配置面。

### `runtime.js`

运行时代码只负责：

```js
const { mergeInternalComponents } = require('@tarojs/shared')
const { components } = require('./components')

mergeInternalComponents(components)
```

必须保留该调用。Taro 编译端和运行端会分别基于组件属性表计算 `p0/p1/p2...` alias；只在编译端调用 `mergeComponents` 会造成属性键整体错位，可能表现为 Image `src` 失效、页面错乱或卡顿。

删除：

```text
mergeReconciler
modifyHydrateData
pure-view -> static-view
attrName
dataKey
runtime-config.js
```

## 配置接口

最终只保留：

```ts
interface Options {
  enable?: boolean
}
```

使用方式：

```js
plugins: [
  'taro-code-inspector',
]
```

或显式启用/禁用：

```js
plugins: [
  ['taro-code-inspector', { enable: true }],
]
```

## 生产环境行为

当插件未启用时，所有接线都跳过：

- 不修改 babel-loader；
- 不执行 `mergeComponents`；
- 不注入 runtimePath；
- 不修改 base.wxml；
- 不增加源码路径字符串。

production 构建必须满足：

```text
JS 中 dataInspect 命中数 = 0
base.wxml 中 data-inspect 命中数 = 0
Inspector 专属 runtime 模块不存在于依赖图
```

不能使用通用的 `mergeInternalComponents` 字符串是否存在作为断言，因为宿主项目的 `@tarojs/plugin-inject` runtime 也会合法调用该函数。测试必须通过 inspector 专属模块路径、模块 ID 或唯一标记判断是否注入。

## 宿主项目迁移要求

将当前项目切换到新版插件时，必须删除旧方案的全部接线，避免新旧属性同时存在或 production 残留：

1. Babel 配置中的旧 `data-insp-path` 插件；
2. `@tarojs/plugin-inject` 组件映射中的旧 `data-insp-path`；
3. webpack EntryPlugin 注入的旧 runtime；
4. `src/utils/inspPath.ts` 或等价 `modifyHydrateData` 文件；
5. 旧本地插件目录。

宿主项目已有的其他 plugin-inject 属性（如 `data-name`、`data-observe`）不得删除。

## 兼容性与边界

1. **React/Preact JSX**：支持简单标识符形式的 Taro 内置组件。
2. **Vue SFC**：不支持。
3. **H5**：不承诺。Babel 的 `dataInspect` 是普通 React prop，H5 输出行为与小程序模板不同；README 不再宣传 H5 完整支持。
4. **小程序平台**：模板/runtimePath 机制属于 Taro mini 共享能力，首要验证微信小程序。
5. **WXML 属性名**：固定使用全小写 kebab `data-inspect`，避免大小写归一化歧义。
6. **事件 dataset**：不保证可读，见非目标说明。
7. **组件别名**：`import { View as TaroView }` 本期不识别。
8. **自定义组件**：不直接注入；其内部受支持的 Taro 内置组件会注入。

## 测试设计

### 静态模块一致性测试

断言：

- `index.js` 与 `runtime.js` 引用同一个 `components.js`；
- 组件映射全部为：

```text
data-inspect -> i.dataInspect
```

- 不存在运行时生成或写入配置文件的逻辑。

### Babel 单元测试

覆盖：

1. View/Text/Image 等白名单组件注入 `dataInspect`；
2. 路径、行号、列号和元素名准确；
3. 已有 `dataInspect` 不覆盖；
4. Fragment、Block、自定义组件、member expression 跳过；
5. 文件名或目录名包含下划线、空格、中文时值保持完整；
6. Windows 路径使用 `path.relative` 后结果可接受。

### development 集成构建

断言：

1. 构建成功；
2. JS 产物中存在 `dataInspect`；
3. `base.wxml` 中存在 `data-inspect="{{...}}"`；
4. WXML 绑定最终指向与运行端一致的 alias `pN`；
5. Inspector 专属 runtime 模块已注入；
6. Inspector runtime 中调用 `mergeInternalComponents`；
7. Inspector runtime 中不存在 `modifyHydrateData`；
8. Inspector runtime 中不存在 pure-view 升级逻辑；
9. 不存在 `runtime-config.js` 生成和写入代码。

### 微信开发者工具人工验证

1. 页面布局、图片、滚动正常；
2. 普通 View 有 `data-inspect`；
3. 无事件纯容器 View 也有 `data-inspect`；
4. Text/Image/Button/ScrollView/Swiper 属性值正确；
5. 属性值为正确源码路径；
6. 无空属性、属性错位或明显卡顿；
7. 不以 `dataset.inspect` 是否存在作为验收条件。

### production 集成构建

断言：

- `dataInspect` 零命中；
- `data-inspect` 零命中；
- Inspector 专属 runtime 模块未注入；
- app.js/app.json 入口结构正常；
- 宿主已有 plugin-inject 等其他 runtime 正常存在，不应被误判为 Inspector 残留。

## README 变更

README 更新为：

- 最终属性名 `data-inspect`；
- 解释内部使用 `dataInspect` 普通 prop 中转；
- 删除事件 `dataset.inspect` 读取示例；
- 删除 `attrName`、`components`、`skipElements` 配置；
- 删除 hydrate/pure-view 显式补丁说明；
- 强调 `mergeComponents + mergeInternalComponents` 必须双侧同步；
- 删除 H5 完整支持声明；
- 明确仅提供 WXML 面板源码定位，不提供 IDE 打开交互。

## 成功标准

满足以下条件即完成：

1. 用户仅在 Taro config 中注册一个插件；
2. 微信开发者工具 WXML 面板显示 `data-inspect="路径:行:列:元素名"`；
3. 无 IDE、服务、长按和 hover 代码；
4. 无 `modifyHydrateData` 和 pure-view 修复代码；
5. 编译端/运行端使用同一个静态组件属性表；
6. 页面布局、图片加载和滚动无回归；
7. production 构建零残留。
