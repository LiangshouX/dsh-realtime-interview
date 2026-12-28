import { test } from 'node:test'
import assert from 'node:assert/strict'
import { extractTextFromHtml, splitJobDescription, decodeEntities } from '../src/host/html.js'

test('剥掉脚本与样式，只留正文', () => {
  const html = `<html><head><style>.x{color:red}</style><script>alert(1)</script></head>
    <body><div class="job-detail"><h1>高级后端工程师</h1><p>负责订单系统</p></div></body></html>`
  const result = extractTextFromHtml(html)
  assert.match(result.text, /高级后端工程师/)
  assert.match(result.text, /负责订单系统/)
  assert.doesNotMatch(result.text, /alert\(1\)/)
  assert.doesNotMatch(result.text, /color:red/)
})

test('嵌套同名标签后的职位正文完整保留', () => {
  const html = `<title>后端岗位</title><nav>导航</nav>
    <DIV data-note="x > y" class="job-detail"><div>招聘</div>
      <!-- </div> --><div><div>岗位职责</div>负责订单和支付系统的可用性、容量规划与故障排查。</div>
      <p>任职要求：熟悉分布式系统设计并有生产系统实践。</p>
    </DIV><footer>站点页脚</footer>`
  const result = extractTextFromHtml(html)
  assert.equal(result.title, '后端岗位')
  assert.ok(result.text.length >= 40)
  assert.match(result.text, /容量规划与故障排查/)
  assert.match(result.text, /生产系统实践/)
  assert.doesNotMatch(result.text, /导航|站点页脚|x > y/)
})

test('JD 按「岗位职责 / 任职要求 / 加分项」切段', () => {
  const text = [
    '高级后端工程师',
    '岗位职责：',
    '负责订单系统稳定性。',
    '任职要求：',
    '5 年以上 Java 经验，熟悉分布式。',
    '加分项：',
    '有开源项目经验。',
  ].join('\n')
  const sections = splitJobDescription(text)
  assert.match(sections.responsibilities, /订单系统稳定性/)
  assert.match(sections.requirements, /Java 经验/)
  assert.match(sections.bonus, /开源项目/)
  assert.match(sections.overview, /高级后端工程师/)
})

test('没有小标题的 JD 不会被编造出分段', () => {
  const sections = splitJobDescription('就一句话的岗位描述。')
  assert.equal(sections.responsibilities, '')
  assert.equal(sections.requirements, '')
  assert.match(sections.overview, /就一句话/)
})

test('标题只在行首独立出现或带分隔符时生效', () => {
  const sections = splitJobDescription([
    '项目经验有相关者优先。', '优先考虑跨组协作经验。',
    '【岗位职责】负责搜索服务。', '任职要求', '熟悉 Java，有相关经验者优先。',
    '（加分项）：熟悉向量检索。', '[任职要求] 有生产系统经验。',
  ].join('\n'))
  assert.deepEqual(sections, {
    overview: '项目经验有相关者优先。\n优先考虑跨组协作经验。',
    responsibilities: '负责搜索服务。',
    requirements: '熟悉 Java，有相关经验者优先。\n有生产系统经验。',
    bonus: '熟悉向量检索。',
  })
})

test('HTML 实体被解开', () => {
  assert.equal(decodeEntities('A &amp; B &lt;tag&gt; &#65;'), 'A & B <tag> A')
  assert.equal(decodeEntities('&#x1F600; &#128512; &#x110000; &#1114112; &#xD800; &#57343;'),
    '😀 😀 &#x110000; &#1114112; &#xD800; &#57343;')
})
