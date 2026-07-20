const COMPONENT_NAMES = Object.freeze([
  'View', 'Icon', 'Progress', 'RichText', 'Text', 'Button',
  'Checkbox', 'CheckboxGroup', 'Form', 'Input', 'Label', 'Picker',
  'PickerView', 'PickerViewColumn', 'Radio', 'RadioGroup', 'Slider',
  'Switch', 'CoverImage', 'Textarea', 'CoverView', 'MovableArea',
  'MovableView', 'ScrollView', 'Swiper', 'SwiperItem', 'Navigator',
  'Audio', 'Camera', 'Image', 'LivePlayer', 'Video', 'Canvas', 'Ad',
  'WebView', 'Map',
  'StickySection', 'GridView', 'GridBuilder', 'ListView', 'ListBuilder',
  'StickyHeader', 'Editor', 'MatchMedia', 'FunctionalPageNavigator',
  'LivePusher', 'OfficialAccount', 'OpenData', 'NavigationBar',
  'PageMeta', 'VoipRoom', 'AdCustom', 'PageContainer', 'ShareElement',
  'KeyboardAccessory', 'RootPortal', 'ChannelLive', 'ChannelVideo',
  'Snapshot', 'Span', 'OpenContainer', 'DraggableSheet',
  'NestedScrollHeader', 'NestedScrollBody',
])

const components = Object.freeze(COMPONENT_NAMES.reduce((result, name) => {
  result[name] = Object.freeze({ 'data-inspect': '' })
  return result
}, {}))

module.exports = { COMPONENT_NAMES, components }
