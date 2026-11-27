// Render the actual Vue templates without mounting a WeChat runtime.
// Icons and unrelated child components stay inert; date helpers run unchanged.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { execFileSync } = require('node:child_process')
const ts = require('typescript')
const { parse, compileTemplate } = require('@vue/compiler-sfc')
const vue = require('vue')

const root = path.resolve(__dirname, '..')
const baseline = process.argv.includes('--baseline')
const evaluate = (source, runtimeRequire = require) => {
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText
  const result = { exports: {} }
  new Function('require', 'module', 'exports', code)(runtimeRequire, result, result.exports)
  return result.exports
}
const dates = evaluate(fs.readFileSync(path.join(root, 'src/utils/date.ts'), 'utf8'))
const loadTemplate = (filename) => {
  const source = baseline
    ? execFileSync('git', ['show', `HEAD:${filename}`], { cwd: root, encoding: 'utf8' })
    : fs.readFileSync(path.join(root, filename), 'utf8')
  const { descriptor } = parse(source)
  const compiled = compileTemplate({
    source: descriptor.template.content, filename, id: 'record-date-regression',
    compilerOptions: { isCustomElement: tag => !/^[A-Z]/.test(tag) },
  })
  assert.deepEqual(compiled.errors, [])
  return evaluate(compiled.code, name => name === 'vue'
    ? { ...vue, resolveComponent: component => component }
    : require(name)).render
}
const card = loadTemplate('src/components/RecordCard.vue')
const detail = loadTemplate('src/pages/record/detail.vue')
const fixture = (recordDate, isBackfilled = true) => ({
  id: 'record-date-check', authorId: 'me', authorName: '日期测试',
  authorAvatarUrl: '', mood: 'happy', emotion: '愉快', content: '补记测试',
  recordDate, createdAt: '2026-11-26T11:47:00.000Z', isBackfilled,
  visibility: 'private', allowComments: false, images: [],
  comments: [{ id: 'comment-check', authorId: 'partner', authorName: '对象',
    createdAt: '2026-11-26T12:10:00.000Z', content: '评论时间应独立显示' }],
})
const render = (template, record) => template({
  ...dates, record, store: { user: { avatarUrl: '' }, activeRelationship: null },
  detailLoading: false, detailRefreshing: false, editingCommentId: '',
  comment: '', editingComment: '',
}, [])
const text = (node) => typeof node === 'string' ? node
  : Array.isArray(node) ? node.map(text).join('')
  : node && typeof node === 'object' && typeof node.type !== 'symbol' ? text(node.children) : ''
const find = (node, className) => {
  if (!node || typeof node !== 'object') return null
  if (!Array.isArray(node) && String(node.props?.class || '').split(/\s+/).includes(className)) return node
  for (const child of Array.isArray(node) ? node : Array.isArray(node.children) ? node.children : []) {
    const result = find(child, className)
    if (result) return result
  }
  return null
}

for (const [day, expected] of [
  ['2026-11-20', '2026年11月20日'],
  ['2026-10-01', '2026年10月1日'],
  ['2025-12-31', '2025年12月31日'],
  ['2024-02-29', '2024年2月29日'],
]) {
  const record = fixture(day)
  const cardTree = render(card, record)
  const detailTree = render(detail, record)
  assert.equal(text(find(cardTree, 'record__time')), expected, `卡片应显示所选记录日期 ${day}`)
  assert.equal(text(find(detailTree, 'record-time')), expected, `详情应显示所选记录日期 ${day}`)
  assert.equal(text(find(detailTree, 'backfill')), `补记时间：${dates.formatDateTime(record.createdAt)}`)
  assert.ok(text(find(detailTree, 'comment-meta__actions')).includes(dates.formatDateTime(record.comments[0].createdAt)))
}
const regular = fixture('2026-11-26', false)
assert.equal(text(find(render(card, regular), 'record__time')), dates.formatDateTime(regular.createdAt))
assert.equal(text(find(render(detail, regular), 'record-time')), dates.formatDateTime(regular.createdAt))
assert.equal(find(render(detail, regular), 'backfill'), null)
assert.equal(dates.formatRecordDate(''), '')
assert.equal(dates.formatRecordDate('invalid-date'), 'invalid-date')
console.log(`PASS (${process.env.TZ || 'system timezone'}): 卡片/详情补记日期、跨月/跨年/闰日、真实补记时间、普通记录及评论时间、异常输入`)
