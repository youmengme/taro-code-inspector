# `data-inspect` 普通 Prop 中转方案设计

## 背景

当前 `taro-code-inspector` v0.1.0 给 JSX 注入真正的 `data-*` prop：

```tsx
<View data-insp-path="src/pages/index.tsx:12:5:View" />
```

Taro 小程序运行时的 `hydrate()` 会过滤所有以 `data-` 开头的 props，因此当前版本还需要：

- `modifyHydrateData` 补回属性值；
- `pure-view -> static-view` 使纯容器 View 渲染枚举属性。

参考 `zev-zhao/taro-code-inspector` 的普通 prop 中转思路，本次改为 JSX 内部传递 `dataInspect`，WXML 模板输出 `data-inspect`，从而删除上述两个运行时补丁。

本插件只提供微信开发者工具 WXML 面板源码定位，不实现事件交互或 IDE 打开能力。

## 目标

1. Babel 给 Taro 内置 JSX 元素注入普通 prop `dataInspect`。
2. 微信小程序 WXML 输出 `data-inspect="源码路径"`。
3. WXML 面板可直接查看源码文件、行、列、元素名。
4. 删除 `modifyHydrateData` 和 pure-view 升级逻辑。
5. 编译端和运行端使用同一组件属性表，避免 Taro alias 错位。
6. 用户只需在 Taro config 中注册一个插件。
7. 默认 development + weapp 生效；默认 production 构建零残留。

## 非目标

本次不实现：

- `e.currentTarget.dataset.inspect`；
- 本地 HTTP 服务；
- 长按、点击、快捷键或 hover；
- `launch-ide`；
- Vue SFC；
- H5/RN；
- 动态属性名；
- 用户自定义模板组件表。

### 为什么不承诺事件 dataset

普通 prop `dataInspect` 不会写入 Taro 虚拟 Element 的 `dataset`。虽然最终 WXML 存在 `data-inspect`，TaroEvent 仍会用虚拟 Element 的 dataset 覆盖原生事件 dataset，所以 React 事件回调不保证能取得 `dataset.inspect`。

本插件只以 WXML 面板显示为成功标准。

## 数据链路

```text
JSX 普通 prop: dataInspect
        ↓
Taro hydrate 普通属性数据
        ↓
运行端 alias: dataInspect -> pN
        ↓
WXML: data-inspect="{{i.pN}}"
```

Babel 输出：

```tsx
<View dataInspect="src/pages/index.tsx:12:5:View" />
```

组件属性补丁：

```js
{
  View: {
    'data-inspect': '',
  },
}
```

这里必须使用 **JavaScript 空字符串 `''`**，不能使用字符串 `"''"`，也不使用 `i.dataInspect` fallback。Taro 会为 `data-inspect` 生成 `dataInspect -> pN` alias，并生成直接读取 `i.pN` 的模板绑定。

不保留 fallback 的原因：若运行端遗漏 `mergeInternalComponents`，`i.dataInspect` fallback 可能让 `data-inspect` 看似有值，但其他既有属性已整体错位，掩盖 Image `src` 失效等严重问题。

## 为什么不需要 hydrate 和 pure-view 补丁

### hydrate

Taro 只过滤真正以 `data-` 开头的 prop：

```text
data-inspect -> 被过滤
dataInspect  -> 普通属性，不被过滤
```

因此 `dataInspect` 正常进入 hydrate 数据，无需 `modifyHydrateData`。

### pure-view

Taro 的 `isHasExtractProp()` 只排除 class/style/id 和真正的 `data-*` props。`dataInspect` 是普通属性，因此 View 会被识别为具有提取属性，不进入只渲染精简字段的 `pure-view`。

本方案不注入空事件，也不改变业务事件冒泡行为。

## 架构

```text
index.js
├─ development + weapp 门禁
├─ 注册 Babel 插件
├─ template.mergeComponents
└─ runtimePath 注入 runtime.js

components.js
└─ 发布时固定的 Taro 3.6.29 + weapp 不可变组件 manifest

babel-plugin.js
└─ 给补丁表中的 JSXIdentifier 注入 dataInspect

runtime.js
└─ mergeInternalComponents(components)
```

删除 `runtime-config.js`。编译端、Babel 端和 runtime 直接引用同一个 `components.js` 源码模块，不再构建期修改安装包目录，避免只读 node_modules、并行构建和配置覆盖问题。

## `components.js`

组件 manifest 必须是发布时确定、不可变的字面量，**不能**在模块加载时从 `internalComponents` 动态派生。`internalComponents` 会被各平台 runtime 的 `mergeInternalComponents()` 原地修改；Node 编译端和小程序 runtime 的加载时机不同，动态取 keys 会得到不同快照并造成 alias 错位。

Taro 3.6.29 微信端完整来源由两部分组成：

1. `@tarojs/shared.internalComponents` 的基础组件；
2. `@tarojs/plugin-platform-weapp/dist/runtime.js` 中追加的微信平台组件。

发布时固定 manifest：

```js
const COMPONENT_NAMES = Object.freeze([
  // Taro 3.6.29 基础物理组件
  'View', 'Icon', 'Progress', 'RichText', 'Text', 'Button',
  'Checkbox', 'CheckboxGroup', 'Form', 'Input', 'Label', 'Picker',
  'PickerView', 'PickerViewColumn', 'Radio', 'RadioGroup', 'Slider',
  'Switch', 'CoverImage', 'Textarea', 'CoverView', 'MovableArea',
  'MovableView', 'ScrollView', 'Swiper', 'SwiperItem', 'Navigator',
  'Audio', 'Camera', 'Image', 'LivePlayer', 'Video', 'Canvas', 'Ad',
  'WebView', 'Map',

  // @tarojs/plugin-platform-weapp 3.6.29 追加的物理组件
  'StickySection', 'GridView', 'GridBuilder', 'ListView', 'ListBuilder',
  'StickyHeader', 'Editor', 'MatchMedia', 'FunctionalPageNavigator',
  'LivePusher', 'OfficialAccount', 'OpenData', 'NavigationBar',
  'PageMeta', 'VoipRoom', 'AdCustom', 'PageContainer', 'ShareElement',
  'KeyboardAccessory', 'RootPortal', 'ChannelLive', 'ChannelVideo',
  'Snapshot', 'Span', 'OpenContainer', 'DraggableSheet',
  'NestedScrollHeader', 'NestedScrollBody',
])
```

明确排除特殊逻辑节点：

```text
Block / Slot / SlotView / NativeSlot / Script
```

三端（Node 插件入口、Babel、Inspector runtime）都只从该字面量数组构造补丁，不读取可变 `internalComponents` 的 keys。

```js
const components = Object.freeze(COMPONENT_NAMES.reduce((result, name) => {
  result[name] = Object.freeze({ 'data-inspect': '' })
  return result
}, {}))
```

该 manifest 只承诺 Taro 3.6.29 + weapp。升级 Taro 时必须从目标版本源码重新核对基础和平台扩展组件清单。

## `index.js`

### 门禁

默认只在以下条件同时成立时启用：

```text
NODE_ENV === development
TARO_ENV === weapp
```

`options.enable` 只覆盖环境开关，不覆盖平台限制：即使 `enable: true`，非 weapp 平台仍不注册 Babel、模板和 runtime。

默认行为矩阵：

| NODE_ENV | TARO_ENV | enable | 生效 |
| --- | --- | --- | --- |
| development | weapp | undefined | 是 |
| development | weapp | false | 否 |
| production | weapp | undefined | 否 |
| production | weapp | true | 是（用户主动覆盖） |
| 任意 | h5/rn/其他 | 任意 | 否 |

“production 零残留”指默认配置；显式 `enable: true` 属于用户主动覆盖。

### Babel 接线

通过 `modifyWebpackChain` 给 script rule 的 `babelLoader` 追加 `babel-plugin.js`。只有通过 development + weapp 门禁后才注册该 hook。

### 模板和 runtime 接线

在 `onSetupClose` 中：

```js
platform.template.mergeComponents(ctx, components)
```

并把 `runtime.js` 加入 `platform.runtimePath`。

不再包含：

- `attrName`；
- 动态 `components`；
- `skipElements`；
- `runtime-config.js` 写入；
- 服务、端口或 IDE 逻辑。

## `babel-plugin.js`

Babel 插件引用 `COMPONENT_NAMES`，仅按 JSX 标签文本匹配简单 `JSXIdentifier`：

- 白名单标签注入 `dataInspect`；
- 已有 `dataInspect` 时不覆盖；
- JSXMemberExpression、自定义名称、别名名称不处理；
- 跳过 node_modules。

已知限制：如果业务定义了与 Taro 组件同名的自定义组件，例如：

```tsx
import View from './CustomView'
<View />
```

它会因为标签文本同名而被注入。本期不做 scope binding/import source 分析，README 必须明确该限制。

路径生成：

```js
const cwd = state.file.opts.cwd || process.cwd()
const relativePath = path.relative(cwd, filename).split(path.sep).join('/')
```

格式：

```text
相对路径:1-based 行:1-based 列:元素名
```

列号使用 `node.loc.start.column + 1`。

已有属性策略：只要存在 `dataInspect`，无论值为空字符串、表达式还是 undefined，均不覆盖，尊重用户显式声明。测试和 README 不承诺所有模板节点都有非空值，只保证 Babel 成功注入的目标节点值非空。

## `runtime.js`

只执行：

```js
const { mergeInternalComponents } = require('@tarojs/shared')
const { components } = require('./components')

mergeInternalComponents(components)
```

删除：

- `mergeReconciler`；
- `modifyHydrateData`；
- pure-view 升级；
- `attrName` / `dataKey`；
- `runtime-config.js`。

`mergeInternalComponents` 必须保留。编译端和运行端分别计算 `p0/p1...` alias，只做 `mergeComponents` 会造成相关组件所有属性整体错位，表现为 Image `src` 失效、页面错乱或卡顿。

## 配置接口

只保留：

```ts
interface Options {
  enable?: boolean
}
```

使用：

```js
plugins: [
  'taro-code-inspector',
]
```

## package.json 变更

1. `files`：
   - 增加 `components.js`；
   - 删除 `runtime-config.js`。
2. package description、keywords 和 README 统一改为 `data-inspect`。
3. peerDependency 收窄至当前验证范围：

```json
{
  "@tarojs/shared": "3.6.29"
}
```

原因：首个稳定版本只承诺经过源码核对和集成验证的 Taro 3.6.29；组件 manifest 与平台 runtime 内部实现绑定。后续支持其他 Taro 版本必须建立对应版本矩阵、重新核对 manifest 后再放宽 peer 范围。

## 同一 `@tarojs/shared` 实例要求

运行端 `mergeInternalComponents()` 必须修改 Taro hydrate 使用的同一 shared 实例。集成测试通过 webpack stats/module identifier 断言：

- Inspector runtime 的 `@tarojs/shared`；
- `@tarojs/runtime` 依赖的 `@tarojs/shared`；

最终解析到同一模块标识/文件路径。

pnpm/yarn 项目若解析出两份 shared，构建应视为不受支持，并在 README 中提供排查方式。

## 宿主项目迁移

切换新版时删除旧方案的全部接线：

1. Babel 中旧 `data-insp-path` 插件；
2. `@tarojs/plugin-inject` 中旧 `data-insp-path` 属性；
3. `insp-path-entry` EntryPlugin；
4. `src/utils/inspPath.ts` 或等价 runtime；
5. 旧本地插件目录。

宿主已有的其他 plugin-inject 属性（如 `data-name`、`data-observe`）必须保留并回归验证。

## 测试

### 单元测试

#### components

- 组件表全部映射为 `'data-inspect': ''`；
- View/Text/Image/Button/ScrollView/Swiper 存在；
- Block/Slot/SlotView/NativeSlot/Script 不存在；
- `COMPONENT_NAMES` 与 `components` keys 完全一致；
- manifest 是固定字面量且不会随 `internalComponents` 后续 mutation 变化；
- 编译端与 runtime 端完整补丁 keyset 和完整 alias map 一致；
- 除 Image 外，Editor、PageContainer 等微信扩展组件的原属性 alias/value 不错位。

#### Babel

- 白名单组件注入 `dataInspect`；
- 路径、元素名、1-based 行列准确；
- 下划线、空格、中文路径保持完整；
- 路径分隔符统一为 `/`；
- 已有空字符串/表达式/undefined 属性均不覆盖；
- Fragment、Block、自定义组件名、member expression、别名名跳过；
- 同名自定义 View 会注入，作为已知限制锁定行为。

### 构建矩阵

| NODE_ENV | TARO_ENV | enable | 预期 |
| --- | --- | --- | --- |
| development | weapp | undefined | 全部接线 |
| development | weapp | false | 零接线 |
| production | weapp | undefined | 零接线 |
| production | weapp | true | 全部接线 |
| development | h5 | undefined/true | 零接线 |

每次使用独立进程和干净输出目录，避免环境变量缓存和旧产物干扰。

### development 集成构建

宿主源码/config 先断言旧 Babel 注册、`insp-path-entry`、`src/utils/inspPath.ts`、旧插件目录引用均已删除。

构建产物断言：

1. JS 产物存在 `dataInspect`；
2. base.wxml 存在 `data-inspect="{{i.pN}}"` 或等价直接 alias 绑定，不存在 `i.dataInspect` fallback；
3. Inspector 专属 runtime 模块已注入；
4. Inspector runtime 调用 `mergeInternalComponents`；
5. Inspector runtime 不含 `modifyHydrateData` 和 pure-view 逻辑；
6. webpack stats 显示 Inspector 和 Taro runtime 使用同一 shared；
7. Image fixture 的 `src`、`mode`、`lazy-load` 等既有属性值正确，防止 alias 错位被源码属性表面成功掩盖。

### 微信开发者工具人工验证

1. 页面布局、图片、滚动正常；
2. 普通 View 有非空 `data-inspect`；
3. 无事件纯容器 View 有非空 `data-inspect`；
4. Text/Image/Button/ScrollView/Swiper 值正确；
5. 属性值对应正确源码位置；
6. 不以 `dataset.inspect` 为验收条件；
7. 第三方或未经过 Babel 的模板节点允许出现空 `data-inspect`。

### production 默认配置

新实现零命中：

- `dataInspect`；
- `data-inspect`；
- Inspector 专属 runtime 模块 ID。

旧实现也必须零命中：

- `data-insp-path`；
- 旧 Babel 插件名/绝对路径；
- `src/utils/inspPath.ts`；
- `insp-path-entry`；
- 旧 Inspector runtime 模块 ID。

同时回归宿主已有 `data-name`、`data-observe` 等业务 plugin-inject 属性仍正常。

不能用通用 `mergeInternalComponents` 字符串是否存在作为 Inspector 残留判断，因为宿主的 `@tarojs/plugin-inject` runtime 也会合法调用该函数。

### npm 包测试

分两步执行：

1. `npm pack --dry-run --json` 只检查发布文件清单；
2. `npm pack --json` 生成实际 tarball，将其安装到一个已预装精确版本 `@tarojs/shared@3.6.29` 的干净 fixture，再从 fixture 执行 `require('taro-code-inspector')` 并实际调用插件入口。

断言 tarball/fixture：

- 包含 `index.js`、`babel-plugin.js`、`runtime.js`、`components.js`；
- 不包含 `runtime-config.js`；
- 从解包后的产物可执行 `require('taro-code-inspector')`；
- package description 和 README 不再宣传旧属性名、dataset、H5 或 IDE 打开能力。

## README 更新

README 只宣传：

- 一行 Taro plugin 接入；
- WXML 面板显示 `data-inspect`；
- 内部通过普通 prop `dataInspect` 中转；
- 默认 development + weapp 生效；
- 编译端/运行端属性表必须同步；
- 当前仅承诺 Taro 3.6.29 + React 18 + webpack5 微信小程序。

删除：

- `dataset.inspect` 示例；
- `attrName`、`components`、`skipElements`；
- H5 完整支持；
- hydrate/pure-view 补丁说明；
- IDE/长按/hover/本地服务相关描述。

## 成功标准

1. 用户只注册一个 Taro plugin；
2. WXML 面板显示 `data-inspect="路径:行:列:元素名"`；
3. 无 IDE、服务、长按、hover、事件 dataset 功能；
4. 无 `modifyHydrateData` 和 pure-view 补丁；
5. 编译端/运行端使用相同静态补丁规则且解析到同一 shared；
6. 页面布局、图片加载、滚动无回归；
7. 默认 production 构建新旧实现均零残留；
8. npm tarball 包含完整运行文件。
