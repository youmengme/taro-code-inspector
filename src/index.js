const { components } = require('./components')

module.exports = (ctx, options = {}) => {
  const isWeapp = process.env.TARO_ENV === 'weapp'
  const environmentEnabled = process.env.NODE_ENV === 'development'
  const enabled = typeof options.enable === 'boolean' ? options.enable : environmentEnabled
  if (!isWeapp || !enabled) return

  ctx.modifyWebpackChain(({ chain }) => {
    if (!chain.module.rules.has('script')) return
    const rule = chain.module.rule('script')
    if (!rule.uses.has('babelLoader')) return
    rule.use('babelLoader').tap((options) => ({
      ...(options || {}),
      plugins: [...((options && options.plugins) || []), require.resolve('./babel-plugin')],
    }))
  })

  ctx.registerMethod({
    name: 'onSetupClose',
    fn(platform) {
      if (!platform || !platform.template) return
      platform.template.mergeComponents(ctx, components)

      const runtimePath = require.resolve('./runtime')
      if (Array.isArray(platform.runtimePath)) platform.runtimePath.push(runtimePath)
      else if (typeof platform.runtimePath === 'string') platform.runtimePath = [platform.runtimePath, runtimePath]
      else platform.runtimePath = [runtimePath]
    },
  })
}
