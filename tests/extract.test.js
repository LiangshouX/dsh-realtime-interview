import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deflateRawSync, deflateSync } from 'node:zlib'
import { extractTextFromUpload, readZipEntry } from '../src/host/extract.js'

test('纯文本简历直接读出正文', () => {
  const result = extractTextFromUpload({
    filename: 'cv.txt',
    mimeType: 'text/plain',
    buffer: Buffer.from('张三\n后端工程师\n招商银行\n', 'utf8'),
  })
  assert.equal(result.ok, true)
  assert.equal(result.kind, 'plain')
  assert.match(result.text, /招商银行/)
})

test('空文件如实报失败', () => {
  const result = extractTextFromUpload({ filename: 'cv.txt', buffer: Buffer.alloc(0) })
  assert.equal(result.ok, false)
  assert.ok(result.warnings.length > 0)
})

test('旧版 .doc 明确说读不了并给替代路径', () => {
  const result = extractTextFromUpload({ filename: 'cv.doc', buffer: Buffer.from('PK\x03\x04junk') })
  assert.equal(result.ok, false)
  assert.match(result.warnings.join(' '), /\.docx|\.pdf|粘贴/)
})

test('不是 zip 的文件不会冒充 docx 被当纯文本读进去', () => {
  const result = extractTextFromUpload({
    filename: 'fake.docx',
    mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    buffer: Buffer.from('not really a zip file'),
  })
  assert.equal(result.ok, false)
  assert.match(result.warnings.join(' '), /docx|PDF|粘贴/)
})

test('二进制内容不会被当成文本简历', () => {
  const result = extractTextFromUpload({
    filename: 'resume.dat',
    buffer: Buffer.from([0x00, 0x01, 0x02, 0x03, 0xff, 0x00, 0x07, 0x00]),
  })
  assert.equal(result.ok, false)
  assert.match(result.warnings.join(' '), /二进制|粘贴/)
})

test('扩展名与文件头对不上时报错而不是乱读', () => {
  const result = extractTextFromUpload({ filename: 'cv.pdf', buffer: Buffer.from('plain text here') })
  assert.equal(result.ok, false)
  assert.match(result.warnings.join(' '), /扩展名|PDF|粘贴/)
})

test('zip 读取器在损坏文件上抛错而不是返回乱码', () => {
  assert.throws(() => readZipEntry(Buffer.from('definitely not a zip'), 'word/document.xml'))
})

test('JD 上传只收纯文本：docx / pdf 被挡住，并给出粘贴这条出路', () => {
  const docx = extractTextFromUpload(
    { filename: 'jd.docx', buffer: Buffer.from('PK\x03\x04junk') },
    { plainOnly: true },
  )
  assert.equal(docx.ok, false)
  assert.match(docx.warnings.join(' '), /只收纯文本|粘贴/)

  const pdf = extractTextFromUpload(
    { filename: 'jd.pdf', buffer: Buffer.from('%PDF-1.7\n...') },
    { plainOnly: true },
  )
  assert.equal(pdf.ok, false)

  // 扩展名伪装成 .txt 的 PDF 也挡得住——判据是文件头，不是文件名。
  const fake = extractTextFromUpload(
    { filename: 'jd.txt', buffer: Buffer.from('%PDF-1.7\n...') },
    { plainOnly: true },
  )
  assert.equal(fake.ok, false)
  assert.match(fake.warnings.join(' '), /只收纯文本/)

  // 真正的纯文本照常读出。
  const markdown = extractTextFromUpload(
    { filename: 'jd.md', buffer: Buffer.from('# 岗位\n后端工程师\n', 'utf8') },
    { plainOnly: true },
  )
  assert.equal(markdown.ok, true)
  assert.match(markdown.text, /后端工程师/)
})

function zip(entries) {
  const localEntries = []
  const centralEntries = []
  let offset = 0
  for (const [entry, content] of Object.entries(entries)) {
    const name = Buffer.from(entry)
    const bytes = Buffer.isBuffer(content) ? content : deflateRawSync(Buffer.from(content))
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50)
    local.writeUInt16LE(8, 8)
    local.writeUInt32LE(bytes.length, 18)
    local.writeUInt16LE(name.length, 26)
    localEntries.push(local, name, bytes)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50)
    central.writeUInt16LE(8, 10)
    central.writeUInt32LE(bytes.length, 20)
    central.writeUInt16LE(name.length, 28)
    central.writeUInt32LE(offset, 42)
    centralEntries.push(central, name)
    offset += local.length + name.length + bytes.length
  }
  const directory = Buffer.concat(centralEntries)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50)
  eocd.writeUInt16LE(centralEntries.length / 2, 8)
  eocd.writeUInt16LE(centralEntries.length / 2, 10)
  eocd.writeUInt32LE(directory.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...localEntries, directory, eocd])
}

function pdfStream(text, { compress, dictionary = '' } = {}) {
  const bytes = Buffer.isBuffer(text) ? text : Buffer.from(text, 'latin1')
  const stream = compress ? compress(bytes) : bytes
  const filter = compress ? '/Filter /FlateDecode' : ''
  return Buffer.concat([
    Buffer.from('<< /Length ' + stream.length + ' ' + filter + ' ' + dictionary + ' >>\nstream\n'),
    stream,
    Buffer.from('\nendstream'),
  ])
}

function pdf(objects) {
  const fragments = [Buffer.from('%PDF-1.7\n')]
  for (const [index, object] of objects.entries()) {
    fragments.push(Buffer.from((index + 1) + ' 0 obj\n'), Buffer.from(object), Buffer.from('\nendobj\n'))
  }
  return extractTextFromUpload({ filename: 'resume.pdf', buffer: Buffer.concat(fragments) })
}

test('PDF 按字体和页资源解码双字节 CID、可变宽度和两种 bfrange', () => {
  const cmap = [
    '3 begincodespacerange', '<20> <7F>', '<0100> <01FF>', '<A00000> <A0FFFF>', 'endcodespacerange',
    '3 beginbfchar', '<41> <0021>', '<0102> <4E2D>', '<A00010> <D83DDE00>', 'endbfchar',
    '2 beginbfrange', '<0103> <0104> [<6587>', '<7B80>]', '<0105> <0106> <00660069>', 'endbfrange',
  ].join('\n')
  const otherCmap = '1 beginbfchar\n<0102> <4EBA>\nendbfchar'
  const result = pdf([
    '<< /Type /Page /Parent 10 0 R /Contents 2 0 R >>',
    pdfStream('BT /F1 12 Tf [<01020103> -15 (\\001\\004) <A000104101050106>] TJ /F2 12 Tf <0102> Tj ET',
      { compress: deflateSync }),
    '<< /Type /Font /ToUnicode 4 0 R >>',
    pdfStream(cmap),
    '<< /Type /Font /ToUnicode 6 0 R >>',
    pdfStream(otherCmap, { compress: deflateSync }),
    '<< /Type /Page /Resources << /Font << /F1 5 0 R >> >> /Contents [8 0 R 9 0 R] >>',
    pdfStream('BT /F1 12 Tf', { compress: deflateRawSync }),
    pdfStream('<0102> Tj ET'),
    '<< /Type /Pages /Resources 11 0 R >>',
    '<< /Font 12 0 R >>',
    '<< /F1 3 0 R /F2 5 0 R >>',
  ])
  assert.equal(result.ok, true)
  assert.equal(result.text, '中文简😀!fifj人\n人')
})

test('PDF 对象图缺失时保留首个同宽映射，并区分前导零和不同字节宽度', () => {
  const result = pdf([
    pdfStream('2 beginbfchar\n<42> <0042>\n<0042> <7532>\nendbfchar'),
    pdfStream('2 beginbfchar\n<0042> <4E59>\n<0043> <4E19>\nendbfchar'),
    pdfStream('BT /F9 11 Tf <4200420043> Tj ET'),
  ])
  assert.equal(result.text, 'B甲丙')
})

test('PDF 拼接同行文本，正确处理嵌套括号、换页符与续行', () => {
  const result = pdf([pdfStream([
    'BT [(Re) -15 <73756d65>] TJ 10 0 Td ( A) Tj 0 -15 TD (foo (bar)\\fX\\',
    'Y\\', 'Z\\(\\)\\101) Tj T* (next) Tj ET',
  ].join('\r\n'))])
  assert.equal(result.text, 'Resume A\nfoo (bar)\fXYZ()A\nnext')
})

test('PDF 跳过可碰巧包含文本算子的图片和嵌入字体流', () => {
  const result = pdf([
    pdfStream('BT (image noise) Tj ET', { compress: deflateSync, dictionary: '/Subtype /Image' }),
    '<< /Type /FontDescriptor /FontFile2 3 0 R >>',
    pdfStream('BT (font noise) Tj ET', { compress: deflateRawSync }),
    pdfStream('BT (Resume) Tj ET'),
  ])
  assert.equal(result.text, 'Resume')
})

test('PDF 的 zlib / raw deflate 和 DOCX 的 ZIP 条目均限制 32 MB 解压输出', () => {
  const large = Buffer.alloc(32 * 1024 * 1024 + 1, 0x20)
  large.write('BT (oversized) Tj ET')
  for (const compress of [deflateSync, deflateRawSync]) {
    const result = pdf([pdfStream(large, { compress }), pdfStream('BT (Resume) Tj ET')])
    assert.equal(result.text, 'Resume')
    assert.match(result.warnings.join(' '), /32 MB.*粘贴/)
  }
  const docx = zip({ 'word/document.xml': deflateRawSync(large) })
  assert.throws(() => readZipEntry(docx, 'word/document.xml'), { code: 'ERR_BUFFER_TOO_LARGE' })
  assert.match(extractTextFromUpload({ filename: 'resume.docx', buffer: docx }).warnings.join(' '), /解析失败.*粘贴/)
})

test('DOCX 过滤文本框回退和修订文字，按序去重页眉并保留单元格制表符', () => {
  const header = '<w:hdr><w:p><w:t>张三</w:t></w:p></w:hdr>'
  const xml = [
    '<w:document><w:body><mc:AlternateContent><mc:Choice><w:p><w:t>文本框</w:t></w:p></mc:Choice>',
    '<mc:Fallback><w:p><w:t>文本框</w:t></w:p></mc:Fallback></mc:AlternateContent>',
    '<w:tbl><w:tr><w:tc><w:p><w:delText xml:space="preserve">旧字</w:delText>',
    '<w:instrText>字段指令</w:instrText><w:t>姓名</w:t></w:p></w:tc>',
    '<w:tc><w:p><w:t>&#x5F20;&#19977;</w:t></w:p></w:tc></w:tr></w:tbl>',
    '<w:p><w:t>&#x1F600; &#128512; &#x110000; &#1114112; &#xD800; &#57343;</w:t></w:p></w:body></w:document>',
  ].join('')
  const buffer = zip({
    'word/document.xml': xml,
    'word/header1.xml': header,
    'word/header2.xml': header,
    'word/header3.xml': '<w:hdr><w:p><w:t>张三</w:t></w:p><w:p><w:t>邮箱</w:t></w:p></w:hdr>',
  })
  const result = extractTextFromUpload({ filename: 'resume.docx', buffer })
  assert.equal(result.ok, true)
  assert.equal(result.text, '张三\n邮箱\n文本框\n姓名\t张三\n😀 😀 &#x110000; &#1114112; &#xD800; &#57343;')
})

test('文本支持 UTF-8、UTF-16LE、UTF-16BE BOM 及无 BOM 的 GB18030', () => {
  const text = '张三\n后端'
  const snippets = [
    Buffer.concat([Buffer.from([0xef, 0xbb, 0xbf]), Buffer.from(text)]),
    Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(text, 'utf16le')]),
    Buffer.concat([Buffer.from([0xfe, 0xff]), Buffer.from(text, 'utf16le').swap16()]),
    Buffer.from('d5c5c8fd0abaf3b6cb', 'hex'),
  ]
  for (const buffer of snippets) {
    const result = extractTextFromUpload({ filename: 'resume.txt', buffer })
    assert.equal(result.ok, true)
    assert.equal(result.text, text)
  }
})
