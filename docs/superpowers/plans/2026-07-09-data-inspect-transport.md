# data-inspect 普通 Prop 中转 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将插件改为 JSX `dataInspect` 普通 prop → WXML `data-inspect`，删除 hydrate/pure-view 补丁，同时保证 Taro 3.6.29 weapp 属性 alias 双侧一致、production 默认零残留。

**Architecture:** 发布固定 `components.js` manifest 作为 Babel/编译/runtime 单一事实源；`index.js` 仅在 development+weapp 注册 Babel、mergeComponents 和 runtimePath；`runtime.js` 只调用 mergeInternalComponents。

**Tech Stack:** Node.js CommonJS、Babel 7、Taro 3.6.29、webpack5、node:test。

## Global Constraints

- 仅承诺 Taro 3.6.29 + React 18 + webpack5 + 微信小程序。
- JSX 内部 prop 固定 `dataInspect`，WXML 属性固定 `data-inspect`。
- 不实现事件 dataset、IDE、本地服务、长按、hover、H5/RN。
- 默认仅 `NODE_ENV=development && TARO_ENV=weapp` 生效。
- 编译端和运行端必须使用同一固定组件 manifest。
- 默认 production 构建中 `dataInspect`、`data-inspect` 和 Inspector runtime 零残留。

---

### Task 1: 固定组件 manifest 与单元测试

**Files:**
- Create: `components.js`
- Create: `test/components.test.js`
- Modify: `package.json`

**Interfaces:**
- Produces: `COMPONENT_NAMES: readonly string[]`、`components: Record<string, {'data-inspect': ''}>`。

- [ ] 写测试，断言基础组件、weapp 扩展组件、排除节点和统一映射。
- [ ] 运行 `node --test test/components.test.js`，确认因文件缺失失败。
- [ ] 创建固定 manifest；包含规格列出的 Taro 3.6.29 基础物理组件和 28 个 weapp 扩展组件，排除 Block/Slot/SlotView/NativeSlot/Script。
- [ ] 运行测试确认通过。

### Task 2: Babel 改为注入 dataInspect

**Files:**
- Modify: `babel-plugin.js`
- Create: `test/babel-plugin.test.js`

**Interfaces:**
- Consumes: `COMPONENT_NAMES`。
- Produces: JSX `dataInspect="relative/path:line:column:Element"`。

- [ ] 写 node:test，覆盖 View/Text/Image、已有属性、自定义组件、路径分隔符和 1-based 列号。
- [ ] 运行测试确认旧插件失败。
- [ ] 改实现：固定 `dataInspect`；使用 `state.file.opts.cwd`；路径分隔符转 `/`；只处理 manifest 中的 JSXIdentifier。
- [ ] 运行测试确认通过。

### Task 3: 简化插件入口与 runtime

**Files:**
- Modify: `index.js`
- Modify: `runtime.js`
- Delete: `runtime-config.js`
- Create: `test/plugin.test.js`

**Interfaces:**
- Consumes: `components`。
- Produces: development+weapp 三条接线，runtime 仅合并组件表。

- [ ] 写 mock ctx/chain/platform 测试，覆盖 dev weapp、prod 默认、enable false、H5。
- [ ] 运行测试确认旧实现失败。
- [ ] 改 index.js：门禁、Babel 接线、mergeComponents、runtimePath；删除动态文件写入、attrName/components/skipElements。
- [ ] 改 runtime.js：只 import components 并 mergeInternalComponents。
- [ ] 删除 runtime-config.js。
- [ ] 运行全部 node:test。

### Task 4: 更新发布元数据与 README

**Files:**
- Modify: `package.json`
- Modify: `README.md`

- [ ] package files 加 components.js、删 runtime-config.js；peer 精确为 @tarojs/shared 3.6.29；新增 `test` 脚本。
- [ ] README 改为 dataInspect → data-inspect，只承诺 WXML 面板、Taro 3.6.29 weapp；删除 dataset/H5/attrName 等旧内容。
- [ ] 跑 `npm pack --dry-run --json` 检查清单。

### Task 5: 集成到 jupiter 验证

**Files:**
- Modify: `/Users/youmeng/Projects/jupiter.worktree/code-inspector/config/index.js`
- Remove old local inspector wiring/files as present.

- [ ] 用目标仓库本地路径注册新版插件，保留业务 plugin-inject 其他属性。
- [ ] 源码搜索确认旧 data-insp-path、insp-path-entry、src/utils/inspPath.ts、旧插件引用清空。
- [ ] dev weapp 构建；检查 dataInspect、data-inspect、Inspector runtime；检查无 modifyHydrateData/pure-view。
- [ ] production weapp 构建；检查新旧属性和 Inspector runtime 全部零残留。
- [ ] 用户用微信开发者工具验证图片、布局、滚动、普通/纯容器 View。

### Task 6: 推送实现

**Files:**
- All implementation/test/docs files.

- [ ] `git diff` 自检。
- [ ] 运行 `npm test`、语法检查、npm pack 检查。
- [ ] 提交实现。
- [ ] 推送 feature 分支供用户验证；用户通过后合并 main。
