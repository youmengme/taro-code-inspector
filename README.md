# taro-source-inspector

面向 Taro 3.6.29 微信小程序的源码定位插件。它在编译期为 Taro 物理组件注入普通 JSX prop：

```tsx
<View dataInspect="src/pages/home/index.tsx:12:5:View" />
```

并在微信开发者工具的 WXML 面板中显示：

```xml
<view data-inspect="src/pages/home/index.tsx:12:5:View"></view>
```

## 安装

```bash
pnpm add -D taro-source-inspector
```

## 使用

```js
// config/index.js
const config = {
  plugins: ['taro-source-inspector'],
}
```

默认仅在 `NODE_ENV=development` 且 `TARO_ENV=weapp` 时接线。可用唯一配置项覆盖环境开关：

```js
plugins: [
  ['taro-source-inspector', { enable: true }],
]
```

`enable` 不会覆盖平台限制；非微信小程序平台始终不接线。默认生产构建不会注册 Babel、模板补丁或 Inspector runtime。

## 工作原理

插件发布一份固定的 Taro 3.6.29 微信端组件清单，供三个环节共同使用：

1. Babel 只为清单中的简单 JSX 标签注入 `dataInspect="相对路径:行:列:元素名"`。
2. 编译端通过 `platform.template.mergeComponents()` 将 `data-inspect` 加入 WXML 属性表。
3. 运行端通过 `mergeInternalComponents()` 合入同一属性表，保证压缩属性别名一致。

已有 `dataInspect` 不会被覆盖。路径相对 Babel 文件的 `cwd` 生成，行列均从 1 开始。

## 支持范围与限制

- 当前只承诺 Taro 3.6.29、React 18、webpack5 和微信小程序。
- 只提供微信开发者工具 WXML 面板中的源码位置属性。
- 组件按 JSX 标签文本匹配，不分析 import 来源。同名自定义组件（例如自定义 `View`）也会被注入，这是当前已知限制。
- 宿主必须保证插件 runtime 与 `@tarojs/runtime` 解析到同一个 `@tarojs/shared@3.6.29` 实例，否则属性别名可能错位。
- 升级 Taro 前需重新核对固定组件清单，不能直接放宽版本范围。

## License

MIT
