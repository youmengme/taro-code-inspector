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

本次不实现本地服务、长按、hover、点击打开 IDE 等交互能力，只保留源码路径属性注入能力。

## 目标

1. Babel 给 JSX 元素注入普通 prop `dataInspect`。
2. 小程序 WXML 中输出 `data-inspect="源码路径"`。
3. 微信开发者工具 WXML 面板可直接查看源码位置。
4. 事件回调中可通过 `e.currentTarget.dataset.inspect` 获取值。
5. 删除 `modifyHydrateData` 和 `pure-view -> static-view` 运行时补丁。
6. 保留编译端与运行端组件属性表同步，避免 Taro 属性 alias 错位。
7. 默认仅 development 生效，production 构建零残留。

## 非目标

本次明确不实现：

- 本地 HTTP 服务；
- 长按、点击或快捷键打开 IDE；
- hover 高亮；
- `launch-ide` 或编辑器探测；
- Vue SFC 模板转换；
- 自定义属性名配置。

## 方案选择

### 采用：普通 prop 中转

数据流固定为：

```text
JSX prop: dataInspect
        ↓
Taro 渲染数据: i.dataInspect
        ↓
WXML 属性: data-inspect
        ↓
事件 dataset: inspect
```

Babel 输出示例：

```tsx
<View dataInspect="src/pages/index.tsx:12:5:View" />
```

模板组件映射：

```js
{
  View: {
    'data-inspect': 'i.dataInspect',
  },
}
```

### 不采用：真正的 `data-inspect` JSX prop

如果 Babel 直接注入 `data-inspect`，Taro `hydrate()` 会继续过滤该值，必须保留 `modifyHydrateData`。这与简化目标冲突。

### 不采用：构建后修改 WXML

postbuild 文本替换只能增加模板属性，无法可靠地将每个动态节点对应的源码位置写入 Taro 渲染数据，不适合该需求。

## 架构

插件保留三个模块：

```text
index.js
├─ development 环境门禁
├─ 注册 Babel 插件
├─ template.mergeComponents
├─ 生成 runtime-config.js
└─ platform.runtimePath 注入 runtime.js

babel-plugin.js
└─ 给 JSXOpeningElement 注入 dataInspect

runtime.js
└─ mergeInternalComponents(components)
```

### `index.js`

职责：

1. 统一环境门禁：
   - `options.enable` 为 boolean 时优先使用；
   - 否则默认 `NODE_ENV === 'development'`。
2. 通过 `modifyWebpackChain` 给 script rule 的 `babelLoader` 追加 Babel 插件。
3. 在 `onSetupClose` 中构造组件属性表：

```js
const componentsMap = {
  View: { 'data-inspect': 'i.dataInspect' },
  Text: { 'data-inspect': 'i.dataInspect' },
  Image: { 'data-inspect': 'i.dataInspect' },
  Button: { 'data-inspect': 'i.dataInspect' },
  ScrollView: { 'data-inspect': 'i.dataInspect' },
  Swiper: { 'data-inspect': 'i.dataInspect' },
}
```

4. 调用 `platform.template.mergeComponents(ctx, componentsMap)`，让编译端生成 WXML 属性绑定及 alias。
5. 构建期生成 `runtime-config.js`，导出同一份 `componentsMap`。
6. 通过 `platform.runtimePath` 注入 `runtime.js`。

属性名固定为：

```js
const JSX_PROP_NAME = 'dataInspect'
const WXML_ATTR_NAME = 'data-inspect'
```

不再暴露 `attrName` 配置，避免内部 prop、WXML 属性和 dataset key 三者配置不一致。

### `babel-plugin.js`

职责：

- 访问 `JSXOpeningElement`；
- 解析元素名；
- 跳过 `Fragment`、`Block` 和无名字节点；
- 跳过 `node_modules`；
- 已有 `dataInspect` 时不覆盖；
- 注入：

```text
dataInspect="相对路径:行:列:元素名"
```

路径继续使用：

```js
path.relative(state.cwd || process.cwd(), filename)
```

列号使用：

```js
node.loc.start.column + 1
```

保留现有 `components` 和 `skipElements` 配置；删除 `attrName` 配置。

### `runtime.js`

运行时代码只负责：

```js
mergeInternalComponents(components)
```

必须保留该调用。Taro 编译端和运行端会分别基于组件属性表计算 `p0/p1/p2...` alias；只在编译端调用 `mergeComponents` 会造成属性键整体错位，可能表现为 Image `src` 失效、页面错乱或卡顿。

删除：

```js
mergeReconciler
modifyHydrateData
pure-view -> static-view
attrName
dataKey
```

`dataInspect` 是普通 prop，不会被 hydrate 的 `data-*` 过滤规则跳过；它也是有效提取属性，因此相关 View 不会进入不渲染枚举属性的 `pure-view` 模板。

## 配置接口

保留：

```ts
interface Options {
  enable?: boolean
  components?: string[]
  skipElements?: string[]
}
```

删除：

```ts
attrName?: string
```

默认组件：

```js
['View', 'Text', 'Image', 'Button', 'ScrollView', 'Swiper']
```

## 生产环境行为

当插件未启用时，三条接线全部跳过：

- 不修改 babel-loader；
- 不执行 `mergeComponents`；
- 不生成或注入 runtime；
- 不修改 base.wxml；
- 不增加源码路径字符串。

生产构建必须满足：

```text
JS 中 dataInspect 命中数 = 0
base.wxml 中 data-inspect 命中数 = 0
app.js 中 mergeInternalComponents 插件 runtime 命中数 = 0
```

## 兼容性与边界

1. **React/Preact JSX**：支持。
2. **Vue SFC**：不支持，本期不处理。
3. **小程序平台**：模板和 runtimePath 方案理论适用于 Taro mini 平台；首要验证微信小程序。
4. **H5**：Babel 会注入 `dataInspect` 普通 React prop。React 对自定义 DOM 属性的大小写/输出行为与小程序不同，因此本次不承诺 H5 输出 `data-inspect`；插件文档应将本版本定位为小程序能力。如需 H5，后续单独设计 Babel 属性名或 H5 transform。
5. **WXML 属性大小写**：最终模板名固定为全小写 kebab `data-inspect`，避免驼峰属性被微信归一化为全小写。
6. **自定义组件**：Babel 会注入 `dataInspect`，但只有最终渲染到默认或配置过模板属性的 Taro 内置组件时，WXML 面板才会显示 `data-inspect`。

## 测试设计

### Babel 单元测试

覆盖：

1. View/Text/自定义组件注入 `dataInspect`；
2. 路径、行号、列号和元素名准确；
3. 已有 `dataInspect` 不覆盖；
4. Fragment/Block 跳过；
5. `skipElements` 生效；
6. 文件名或目录名包含下划线、空格、中文时值保持完整。

### development 集成构建

断言：

1. 构建成功；
2. JS 产物中存在 `dataInspect`；
3. `base.wxml` 中存在 `data-inspect="{{...}}"`；
4. app runtime 中存在 `mergeInternalComponents`；
5. app runtime 中不存在 `modifyHydrateData`；
6. app runtime 中不存在 pure-view 升级逻辑；
7. `runtime-config.js` 的组件表同时包含编译端使用的相同映射。

### 微信开发者工具人工验证

1. 页面布局、图片、滚动正常；
2. 普通 View 有 `data-inspect`；
3. 无事件纯容器 View 也有 `data-inspect`；
4. 属性值为正确源码路径；
5. `e.currentTarget.dataset.inspect` 可取到相同值；
6. 无空属性、属性错位、明显卡顿。

### production 集成构建

断言：

- `dataInspect` 零命中；
- `data-inspect` 零命中；
- Inspector runtime 零注入；
- app.js/app.json 入口结构正常。

## 文档变更

README 更新为：

- 最终属性名 `data-inspect`；
- 事件读取 `dataset.inspect`；
- 解释内部使用 `dataInspect` 普通 prop 中转；
- 删除 `attrName` 配置说明；
- 删除 hydrate/pure-view 显式补丁说明；
- 强调 `mergeComponents + mergeInternalComponents` 必须双侧同步；
- 删除或避免宣传 H5 完整支持，直到单独验证。

## 成功标准

满足以下条件即完成：

1. 用户仅在 Taro config 中注册一个插件；
2. 微信开发者工具 WXML 面板显示 `data-inspect="路径:行:列:元素名"`；
3. 无 IDE、服务、长按和 hover 代码；
4. 无 `modifyHydrateData` 和 pure-view 修复代码；
5. 页面布局、图片加载和滚动无回归；
6. production 构建零残留。
