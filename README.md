# taro-code-inspector

Taro 小程序源码定位插件:为每个 JSX 元素注入 `data-insp-path="文件:行:列:元素名"`,在微信开发者工具的 WXML 面板直接看到每个节点对应的源码位置,事件回调里也能取到。

[code-inspector](https://github.com/zh-lx/code-inspector) 只支持浏览器环境(它的运行时交互代码依赖 `window`/`document`),本插件是其核心思路在 Taro 小程序端的移植,属性格式与其保持一致。

```
<view class="Card-module__card___qyjM4"
      data-insp-path="src/pages/home/components/Card.tsx:29:5:View" ...>
```

## 特性

- ✅ **一行接入**:babel 属性注入 / WXML 模板枚举 / 运行时补值,三个环节收敛在一个 Taro 插件里
- ✅ **仅 dev 生效**:环境门禁内建,生产构建产物与未安装本插件时一致,零泄漏零开销
- ✅ **WXML 面板可见**:处理了 Taro hydrate 跳过 `data-*`、纯容器 View 走 pure-view 精简模板等一系列机制问题(详见[原理](#原理))
- ✅ **事件可取值**:`e.currentTarget.dataset.inspPath` 直接拿到源码位置
- ✅ **H5 同样可用**:H5 是真实 DOM,属性直接渲染,无需额外配置

## 安装

```bash
npm i -D taro-code-inspector
# 或
pnpm add -D taro-code-inspector
```

## 使用

```js
// config/index.js
const config = {
  plugins: [
    'taro-code-inspector',
  ],
}
```

启动 dev 构建(`taro build --type weapp --watch`),在微信开发者工具的 WXML 面板即可看到每个元素上的 `data-insp-path`。

事件回调中取值:

```js
onClick={(e) => {
  console.log(e.currentTarget.dataset.inspPath)
  // => "src/pages/home/index.tsx:12:5:View"
}}
```

## 配置项

```js
plugins: [
  ['taro-code-inspector', {
    // 全部可选
    enable: undefined,          // 覆盖默认门禁;默认 NODE_ENV === 'development'
    attrName: 'data-insp-path', // 属性名,须以 data- 开头
    components: ['View', 'Text', 'Image', 'Button', 'ScrollView', 'Swiper'],
                                // WXML 模板枚举该属性的组件;其余组件不在面板显示,
                                // 但事件 dataset 取值不受影响
    skipElements: ['Fragment', 'Block'], // babel 跳过的 JSX 元素
  }],
]
```

## 原理

小程序端没法照搬 code-inspector(其运行时代码依赖浏览器 DOM),且 Taro 3 的渲染机制带来三个必须逐个解决的问题。插件内部做了三件事:

### 1. babel 注入(编译期)

通过 `modifyWebpackChain` 向 babel-loader 追加一个 babel 插件,给每个 JSX 元素注入 `data-insp-path="相对路径:行:列:元素名"`。跳过 `node_modules`、`Fragment`,已有该属性(透传场景)不覆盖。

### 2. WXML 模板枚举(编译期)

Taro 3 小程序端由固定 base 模板渲染,模板只渲染每个组件**枚举过的属性**,任意 `data-*` 不会出现在 WXML 里。插件在 `onSetupClose` 里调 `platform.template.mergeComponents()` 把属性加进组件属性表,base.wxml 中生成形如 `data-insp-path="{{xs.b(i.p2,'')}}"` 的绑定。

### 3. 运行时同步 + 补值(运行期)

经 `platform.runtimePath`(Taro 官方运行时注入通道)注入 runtime 模块,做两件事:

**属性表双侧同步**:Taro 的属性压缩键(`p0/p1/p2...`)按组件属性表顺序编号,编译端(生成模板)与运行端(写渲染数据)**各自**从 `internalComponents` 计算,两边必须完全一致。只合编译端会导致相关组件**所有属性整体错位**——比如 `Image` 的 `src` 被写到模板读不到的键上,图片全挂。因此构建期生成 `runtime-config.js`,运行端 `mergeInternalComponents()` 合入同一份表。

**hydrate 补值**:Taro runtime 的 `hydrate()`(首屏整树序列化)会显式跳过所有 `data-*` props(只留在 JS 层 dataset),模板绑定永远取到空。插件通过 `modifyHydrateData` 钩子把值补回渲染数据;该钩子执行在压缩键映射之前,值自动映射到 `i.pX`。同时,无事件绑定、且除 class/style/`data-*` 外无其他 props 的 View 会被 Taro 降级为 `pure-view` 精简模板(不渲染任何枚举属性),钩子里将其升级回 `static-view`,纯容器也能显示路径。

## 已知现象与限制

- **面板中属性成对出现**:每个值可能同时以 `data-insp-path` 与 `data-inspPath` 两个属性展示。后者不存在于任何构建产物,是微信把 `data-*` 驼峰化进 dataset 后反射回 webview DOM 的展示行为,无需处理。
- **attrName 用驼峰会被小写化**:WXML 属性名大小写不敏感,`attrName: 'data-inspPath'` 在面板中显示为 `data-insppath`。想要面板显示驼峰,保持默认 kebab 命名即可(微信反射出的副本就是驼峰)。
- **`modifyHydrateData` 是 SINGLE 型钩子**:后注册覆盖先注册。Taro 3.6 官方全家桶无占用,但若宿主项目自行 tap 过该钩子,需要自行合并逻辑。
- **dev 包体积**:每个元素多一串路径字符串,dev 构建体积明显增大属预期(真机预览可能触发 2M 分包限制);生产构建不受影响。
- **框架支持**:React/Preact(JSX)。Vue 的模板需要另做 transform,暂不支持。
- **验证版本**:Taro 3.6.x + React 18 + webpack5,微信小程序 / H5 实测通过;其他小程序平台(alipay/tt/swan/qq)理论可用(template/hydrate 为 mini 端共享代码),欢迎反馈。

## 与 @tarojs/plugin-inject 共存

插件不注册 plugin-inject 实例(Taro 按插件 id 去重,注册两次会互相覆盖),而是直接调用同一层底层 API(`mergeComponents` / `mergeInternalComponents`),与项目中已有的 plugin-inject 配置互不影响。

## 致谢

- [code-inspector](https://github.com/zh-lx/code-inspector) —— 属性格式约定与整体思路来源
- [@tarojs/plugin-inject](https://github.com/NervJS/taro/tree/main/packages/taro-plugin-inject) —— 模板枚举与运行时注入的机制参考

## License

MIT
