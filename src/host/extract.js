/**
 * Getting plain text out of an uploaded resume.
 *
 * **为什么插件要自己解析。** 界面上有一个「上传简历」按钮，用户期待传完就能用。
 * 但插件不该为 PDF 拖进一堆二进制依赖（DSH 插件必须自带一体、随包分发），
 * 也不该假装自己解析不了。
 *
 * 所以这里的策略是**尽力而为 + 如实报告**：
 *
 *   .txt/.md/.json   直接读，最可靠
 *   .docx            自己解 zip（docx 就是 zip + XML），可靠
 *   .pdf             尽力提取（流解码 + 文本算子 + ToUnicode 映射）
 *
 * 任何一种解析出来的文本质量不好，结果里都会带 `warnings`，界面上会把它
 * 显示出来，并同时给出**手动兜底**：粘贴文本，或在 DSH 对话里让助手读文件。
 */
import { inflateRawSync, inflateSync } from 'node:zlib'

const INFLATE_OPTIONS = { maxOutputLength: 32 * 1024 * 1024 }

/** Result of an extraction attempt. */
export const EXTRACT_KIND = {
  PLAIN: 'plain',
  DOCX: 'docx',
  PDF: 'pdf',
  UNKNOWN: 'unknown',
}

/**
 * Extract text from an uploaded file.
 *
 * @param {{filename?: string, mimeType?: string, buffer: Buffer}} file
 * @param {{plainOnly?: boolean}} [options]
 *   `plainOnly: true`（传 JD 时）只接受纯文本；docx/pdf 一律拒绝并给出出路。
 *   简历没有这个限制——它本来就是 word/pdf 交过来的。
 * @returns {{ok: boolean, kind: string, text: string, warnings: string[], chars: number}}
 */
export function extractTextFromUpload(file, options = {}) {
  const filename = typeof file.filename === 'string' ? file.filename : ''
  const lower = filename.toLowerCase()
  const extension = lower.includes('.') ? lower.slice(lower.lastIndexOf('.')) : ''
  const buffer = file.buffer ?? Buffer.alloc(0)

  if (buffer.length === 0) {
    return { ok: false, kind: EXTRACT_KIND.UNKNOWN, text: '', warnings: ['文件是空的'], chars: 0 }
  }

  // 旧版 .doc 是二进制的复合文档格式，本插件不解析它。
  // 但它必须**先于魔数判定**处理：.doc 文件有时也以 PK 开头（OLE 容器），
  // 顺序错了就会得到一句毫无帮助的「不是有效的 zip 文件」。
  if (extension === '.doc') {
    return {
      ok: false,
      kind: EXTRACT_KIND.UNKNOWN,
      text: '',
      warnings: ['旧版 .doc（二进制格式）读不了。存成 .docx 或 .pdf 再传，或者直接把正文粘贴进来。'],
      chars: 0,
    }
  }

  // Sniff by magic bytes: an extension lies more often than a header.
  const isZip = buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b
  const isPdf = buffer.length > 4 && buffer.subarray(0, 4).toString('latin1') === '%PDF'

  // **JD 只收纯文本。** 简历可以是 docx/pdf（有解析器），JD 没有这个必要：
  // 职位描述本来就是一段可粘贴的文字，多支持一种二进制格式只会多一种乱码来源。
  // 这里用扩展名 + 文件头双判据——扩展名可以改，文件头骗不了人。
  if (options.plainOnly === true) {
    const plainExt = extension === '' || ['.txt', '.md', '.markdown', '.text'].includes(extension)
    if (!plainExt || isZip || isPdf) {
      return {
        ok: false,
        kind: EXTRACT_KIND.UNKNOWN,
        text: '',
        warnings: ['JD 只收纯文本（.txt / .md）。请另存为纯文本再传，或把正文粘贴进来。'],
        chars: 0,
      }
    }
  }

  if (isZip) {
    if (extension === '.docx' || extension === '' || extension === '.docm') {
      return extractDocx(buffer)
    }
    return {
      ok: false,
      kind: EXTRACT_KIND.UNKNOWN,
      text: '',
      warnings: [`这是 zip 包（${extension || '无扩展名'}），不是能读的 Word 文档。请传 .docx，或把正文粘贴进来。`],
      chars: 0,
    }
  }
  if (isPdf) {
    return extractPdf(buffer)
  }
  if (extension === '.docx' || extension === '.pdf') {
    return {
      ok: false,
      kind: EXTRACT_KIND.UNKNOWN,
      text: '',
      warnings: [`文件头和扩展名对不上（${extension}），可能改过扩展名。请传真正的 ${extension === '.docx' ? 'Word 文档' : 'PDF'}，或把正文粘贴进来。`],
      chars: 0,
    }
  }

  const text = decodeText(buffer)
  const trimmed = text.trim()
  if (trimmed === '') {
    return { ok: false, kind: EXTRACT_KIND.PLAIN, text: '', warnings: ['文件里没有可读的文字'], chars: 0 }
  }
  // 二进制文件被当纯文本读进来是最糟的失败：读出来是乱码，
  // 但界面会说「读到了 N 字」。用控制字符比例把它拦下来。
  const control = (trimmed.match(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g) ?? []).length
  if (control > trimmed.length / 50) {
    return {
      ok: false,
      kind: EXTRACT_KIND.UNKNOWN,
      text: '',
      warnings: [options.plainOnly === true
        ? '这看起来不是纯文本。JD 只收 .txt / .md，请另存为纯文本或把正文粘贴进来。'
        : '这看起来是二进制文件，不是文本。请传 .txt/.md/.docx/.pdf，或把正文粘贴进来。'],
      chars: 0,
    }
  }
  return { ok: true, kind: EXTRACT_KIND.PLAIN, text: trimmed, warnings: [], chars: trimmed.length }
}

/**
 * Decode a text buffer, preferring UTF-8.
 *
 * @param {Buffer} buffer
 */
function decodeText(buffer) {
  if (buffer[0] === 0xef && buffer[1] === 0xbb && buffer[2] === 0xbf) {
    return buffer.toString('utf8', 3)
  }
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer)
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer)
  const utf8 = buffer.toString('utf8')
  if (!utf8.includes('\uFFFD')) return utf8
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer)
  } catch {
    return new TextDecoder('gb18030', { fatal: false }).decode(buffer)
  }
}

/**
 * Extract text from a `.docx` (a zip whose `word/document.xml` holds the text).
 *
 * @param {Buffer} buffer
 */
export function extractDocx(buffer) {
  try {
    const xml = readZipEntry(buffer, 'word/document.xml')
    if (xml === undefined) {
      return {
        ok: false,
        kind: EXTRACT_KIND.DOCX,
        text: '',
        warnings: ['这个 docx 里没有 word/document.xml，可能不是标准 Word 文档。请另存为 .docx 再传，或把正文粘贴进来。'],
        chars: 0,
      }
    }
    const headers = new Set()
    for (let number = 1; number <= 3; number += 1) {
      const header = docxXmlToText(readZipEntry(buffer, `word/header${number}.xml`) ?? '')
      for (const line of header.split('\n').map(value => value.trim())) {
        if (line) headers.add(line)
      }
    }
    const text = [...headers, docxXmlToText(xml).trim()].filter(Boolean).join('\n')
    if (text === '') {
      return {
        ok: false,
        kind: EXTRACT_KIND.DOCX,
        text: '',
        warnings: ['docx 里没有读到文字（可能是纯图片简历）。请把正文粘贴进来。'],
        chars: 0,
      }
    }
    return { ok: true, kind: EXTRACT_KIND.DOCX, text, warnings: [], chars: text.length }
  } catch (error) {
    return {
      ok: false,
      kind: EXTRACT_KIND.DOCX,
      text: '',
      warnings: [`docx 解析失败：${error && error.message ? error.message : String(error)}。请另存为标准 .docx 再传，或把正文粘贴进来。`],
      chars: 0,
    }
  }
}

/**
 * Turn `word/document.xml` into readable text.
 *
 * @param {string} xml
 */
function docxXmlToText(xml) {
  const entities = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }
  return xml
    .replace(/<(mc:Fallback|w:delText|w:instrText)\b(?:[^>]*\/>|[^>]*>[\s\S]*?<\/\1>)/g, '')
    .replace(/<w:tab\b[^>]*\/>/g, '\t')
    .replace(/<w:br\b[^>]*\/>/g, '\n')
    .replace(/<\/w:p>/g, '\n')
    .replace(/[\t\r\n ]*<\/w:tc>/g, '\t')
    .replace(/(?:\t[\r\n ]*)?<\/w:tr>/g, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&(?:#(?:x([0-9a-f]+)|(\d+))|(lt|gt|quot|apos|amp));/gi, (whole, hex, dec, name) => {
      if (name) return entities[name] ?? whole
      const point = hex === undefined ? Number(dec) : parseInt(hex, 16)
      return point <= 0x10ffff && (point < 0xd800 || point > 0xdfff) ? String.fromCodePoint(point) : whole
    })
    .replace(/\n{3,}/g, '\n\n')
}

/**
 * Read one entry out of a zip archive.
 *
 * A minimal zip reader: find the end-of-central-directory record, walk the
 * central directory, then inflate the entry we want. No dependency, no
 * directory traversal, no zip-slip.
 *
 * @param {Buffer} buffer
 * @param {string} entryName
 * @returns {string|undefined}
 */
export function readZipEntry(buffer, entryName) {
  const eocd = findEndOfCentralDirectory(buffer)
  if (eocd === -1) throw new Error('不是有效的 zip 文件')

  const count = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)

  for (let index = 0; index < count; index += 1) {
    if (buffer.readUInt32LE(offset) !== 0x02014b50) break
    const method = buffer.readUInt16LE(offset + 10)
    const compressedSize = buffer.readUInt32LE(offset + 20)
    const nameLength = buffer.readUInt16LE(offset + 28)
    const extraLength = buffer.readUInt16LE(offset + 30)
    const commentLength = buffer.readUInt16LE(offset + 32)
    const localOffset = buffer.readUInt32LE(offset + 42)
    const name = buffer.subarray(offset + 46, offset + 46 + nameLength).toString('utf8')

    if (name === entryName) {
      const localNameLength = buffer.readUInt16LE(localOffset + 26)
      const localExtraLength = buffer.readUInt16LE(localOffset + 28)
      const dataStart = localOffset + 30 + localNameLength + localExtraLength
      const data = buffer.subarray(dataStart, dataStart + compressedSize)
      if (method === 0) return data.toString('utf8')
      if (method === 8) return inflateRawSync(data, INFLATE_OPTIONS).toString('utf8')
      throw new Error(`不支持的压缩方式：${method}`)
    }

    offset += 46 + nameLength + extraLength + commentLength
  }
  return undefined
}

/**
 * Locate the end-of-central-directory record.
 *
 * @param {Buffer} buffer
 * @returns {number} the offset, or -1
 */
function findEndOfCentralDirectory(buffer) {
  const min = Math.max(0, buffer.length - 65557 - 22)
  for (let offset = buffer.length - 22; offset >= min; offset -= 1) {
    if (buffer.readUInt32LE(offset) === 0x06054b50) return offset
  }
  return -1
}

/**
 * Extract text from a PDF, best effort.
 *
 * The pipeline: inflate the content streams, read the text-showing operators,
 * and translate character codes through the font's ToUnicode map when the
 * document provides one. PDFs without usable text (scanned images) come back
 * empty — and we say so rather than shipping noise.
 *
 * @param {Buffer} buffer
 */
export function extractPdf(buffer) {
  const warnings = []
  const raw = buffer.toString('latin1')
  const { objects, streams } = readPdfObjects(raw)
  inflatePdfStreams(buffer, objects, streams, warnings)
  const toUnicode = collectToUnicodeMaps(streams)
  const fallbacks = [...toUnicode.values()]
  const used = new Set()
  const pieces = []
  for (const page of objects.values()) {
    if (!/\/Type\s*\/Page\b/.test(page.dictionary)) continue
    const contents = pdfEntry(page.dictionary, 'Contents')
    const parts = []
    for (const reference of contents.matchAll(/(\d+)\s+(\d+)\s+R\b/g)) {
      const stream = objects.get(reference[1] + ' ' + reference[2])
      if (stream?.text === undefined) continue
      used.add(stream)
      parts.push(stream.text)
    }
    if (parts.length) {
      pieces.push(extractTextOperators(parts.join('\n'), pageFonts(page, objects, toUnicode), fallbacks))
    }
  }
  for (const stream of streams) {
    if (stream.text === undefined || toUnicode.has(stream) || used.has(stream)) continue
    pieces.push(extractTextOperators(stream.text, pageFonts(stream, objects, toUnicode), fallbacks))
  }
  const text = pieces.filter(Boolean).join('\n').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()

  if (text === '') {
    return {
      ok: false,
      kind: EXTRACT_KIND.PDF,
      text: '',
      warnings: [...warnings, 'PDF 的文本层读不出内容（可能是扫描件或用了特殊编码）。请粘贴文字，或换一个带文本层的 PDF。'],
      chars: 0,
    }
  }
  const garbage = (text.match(/[\uFFFD\u0000-\u0008]/g) ?? []).length
  if (garbage > text.length / 20) {
    warnings.push('PDF 文本层编码不完整，提取结果可能有乱码。请核对预览，必要时改为粘贴文本。')
  }
  return { ok: true, kind: EXTRACT_KIND.PDF, text, warnings, chars: text.length }
}

/** Index ordinary indirect objects and keep compressed bytes out of the object scan. */
function readPdfObjects(raw) {
  const objects = new Map()
  const streams = []
  const markers = /(?:^|[\s>])(?:(\d+)\s+(\d+)\s+obj\b|(endobj)\b|stream(?:\r\n|\n|\r))/g
  let offset = 0
  let object
  let marker
  while ((marker = markers.exec(raw)) !== null) {
    if (marker[1] !== undefined) {
      object = { dictionary: '' }
      objects.set(marker[1] + ' ' + marker[2], object)
    } else if (marker[3]) {
      if (object && !object.dictionary) object.dictionary = raw.slice(offset, marker.index + 1)
      object = undefined
    } else {
      const stream = object ?? {}
      stream.dictionary = raw.slice(offset, marker.index + 1)
      stream.start = markers.lastIndex
      const length = /\/Length\s+(\d+)\b(?!\s+\d+\s+R\b)/.exec(stream.dictionary)
      const declaredEnd = length ? stream.start + Number(length[1]) : -1
      const ending = /(?:\r\n|\r|\n)?endstream\b/y
      ending.lastIndex = declaredEnd
      const hasLength = declaredEnd >= stream.start && ending.test(raw)
      stream.end = hasLength ? declaredEnd : raw.indexOf('endstream', stream.start)
      if (stream.end === -1) break
      streams.push(stream)
      markers.lastIndex = hasLength ? ending.lastIndex : stream.end + 'endstream'.length
    }
    offset = markers.lastIndex
  }
  return { objects, streams }
}

function inflatePdfStreams(buffer, objects, streams, warnings) {
  const binary = new Set()
  for (const object of objects.values()) {
    for (const match of object.dictionary.matchAll(/\/FontFile[23]?\s+(\d+)\s+(\d+)\s+R\b/g)) {
      binary.add(objects.get(match[1] + ' ' + match[2]))
    }
  }
  let remaining = INFLATE_OPTIONS.maxOutputLength
  let limited = false
  for (const stream of streams) {
    const { dictionary, start, end } = stream
    if (binary.has(stream) || /\/Length1\b/.test(dictionary) ||
        /\/Subtype\s*\/(?:Image|Type1C|CIDFontType0C|OpenType)\b/.test(dictionary) ||
        /\/Type\s*\/(?:ObjStm|XRef|Metadata)\b/.test(dictionary)) continue
    const flate = /\/Filter\s*(?:\[\s*)?\/(?:FlateDecode|Fl)\b/.test(dictionary)
    if (!flate && /\/Filter\b/.test(dictionary)) continue
    const bytes = buffer.subarray(start, end)
    const plain = flate ? '' : bytes.toString('latin1')
    let decoded = bytes
    if (flate || !/\b(?:BT|ET|Tj|TJ|Tf|Td|TD|beginbfchar|beginbfrange)\b/.test(plain)) {
      try {
        try {
          decoded = inflateSync(bytes, INFLATE_OPTIONS)
        } catch (error) {
          if (error.code === 'ERR_BUFFER_TOO_LARGE') throw error
          decoded = inflateRawSync(bytes, INFLATE_OPTIONS)
        }
      } catch (error) {
        if (error.code === 'ERR_BUFFER_TOO_LARGE') {
          limited = true
          continue
        }
        if (flate) continue
      }
    }
    if (decoded.length > remaining) {
      limited = true
      continue
    }
    remaining -= decoded.length
    stream.text = plain && decoded === bytes ? plain : decoded.toString('latin1')
  }
  if (limited) warnings.push('PDF 文本流超过 32 MB 解压上限，部分内容未读取。请核对预览，或把正文粘贴进来。')
}

/** Read a dictionary-valued or reference-valued entry from a PDF object. */
function pdfEntry(dictionary, key) {
  // A name ends before whitespace or a PDF delimiter; /Font must not match /FontDescriptor.
  const match = new RegExp('/' + key + '(?=[\\s/<>()\\[\\]])\\s*').exec(dictionary)
  if (!match) return ''
  const start = match.index + match[0].length
  if (dictionary.startsWith('<<', start)) {
    const delimiters = /<<|>>/g
    let depth = 0
    delimiters.lastIndex = start
    let token
    while ((token = delimiters.exec(dictionary)) !== null) {
      depth += token[0] === '<<' ? 1 : -1
      if (depth === 0) return dictionary.slice(start, delimiters.lastIndex)
    }
    return ''
  }
  return /^(\d+\s+\d+\s+R\b|\[[^\]]*\])/.exec(dictionary.slice(start))?.[0] ?? ''
}

function referencedObject(entry, objects) {
  const match = /^(\d+)\s+(\d+)\s+R\b/.exec(entry)
  return match ? objects.get(match[1] + ' ' + match[2]) : undefined
}

function pageFonts(object, objects, toUnicode) {
  let resources = ''
  const visited = new Set()
  while (object && !visited.has(object)) {
    visited.add(object)
    resources = pdfEntry(object.dictionary, 'Resources')
    if (resources) break
    object = referencedObject(pdfEntry(object.dictionary, 'Parent'), objects)
  }
  const resourceDictionary = referencedObject(resources, objects)?.dictionary ?? resources
  const fontEntry = pdfEntry(resourceDictionary, 'Font')
  const dictionary = referencedObject(fontEntry, objects)?.dictionary ?? fontEntry
  const fonts = new Map()
  for (const font of dictionary.matchAll(/\/([^\s/<>()\[\]]+)\s+(\d+)\s+(\d+)\s+R\b/g)) {
    const fontObject = objects.get(font[2] + ' ' + font[3])
    if (!fontObject) continue
    const cmap = referencedObject(pdfEntry(fontObject.dictionary, 'ToUnicode'), objects)
    if (toUnicode.has(cmap)) fonts.set('/' + font[1], [toUnicode.get(cmap)])
    else if (!cmap && !pdfEntry(fontObject.dictionary, 'ToUnicode')) fonts.set('/' + font[1], [])
  }
  return fonts
}

/** Preserve the encoded width of each source code and keep large ranges compact. */
function collectToUnicodeMaps(streams) {
  const maps = new Map()
  for (const stream of streams) {
    if (!stream.text || !/beginbf(?:char|range)\b/.test(stream.text)) continue
    const chars = new Map()
    const ranges = [[], [], [], [], []]
    const spaces = [[], [], [], [], []]
    const source = stream.text.replace(/%[^\r\n]*/g, '')
    for (const block of source.matchAll(/begin(codespacerange|bfchar|bfrange)\b([\s\S]*?)end\1\b/g)) {
      const entries = /<([0-9a-f\s]*)>\s*<([0-9a-f\s]*)>(?:\s*(?:\[(.*?)\]|<([0-9a-f\s]*)>))?/gis
      // In bfchar and codespacerange blocks each entry has exactly two operands.
      const pairs = /<([0-9a-f\s]*)>\s*<([0-9a-f\s]*)>/gi
      for (const match of block[2].matchAll(block[1] === 'bfrange' ? entries : pairs)) {
        const first = match[1].replace(/\s/g, '').toUpperCase()
        const second = match[2].replace(/\s/g, '').toUpperCase()
        const width = first.length / 2
        if (!Number.isInteger(width) || width < 1 || width > 4) continue
        if (block[1] === 'bfchar') {
          chars.set(first, hexToString(second))
          continue
        }
        const low = parseInt(first, 16)
        const high = parseInt(second, 16)
        if (first.length !== second.length || high < low) continue
        if (block[1] === 'codespacerange') {
          spaces[width].push({ low, high })
        } else if (match[3] !== undefined) {
          let code = low
          for (const dest of match[3].matchAll(/<([0-9a-f\s]*)>/gi)) {
            if (code > high) break
            const key = code.toString(16).toUpperCase().padStart(first.length, '0')
            chars.set(key, hexToString(dest[1].replace(/\s/g, '')))
            code += 1
          }
        } else if (match[4]) {
          const dest = match[4].replace(/\s/g, '')
          if (dest) ranges[width].push({ low, high, dest })
        }
      }
    }
    for (const list of ranges) list.sort((a, b) => a.low - b.low)
    maps.set(stream, { chars, ranges, spaces })
  }
  return maps
}

/** Decode a PDF CMap destination in UTF-16BE. */
function hexToString(hex) {
  const bytes = Buffer.from(hex, 'hex')
  if (bytes.length === 1) return bytes.toString('latin1')
  return bytes.subarray(0, bytes.length & ~1).swap16().toString('utf16le')
}

function lookupRange(ranges, code) {
  let start = 0
  let end = ranges.length
  while (start < end) {
    const middle = (start + end) >>> 1
    const range = ranges[middle]
    if (code < range.low) end = middle
    else if (code > range.high) start = middle + 1
    else {
      const offset = code - range.low
      if (offset === 0) return hexToString(range.dest)
      const next = BigInt('0x' + range.dest) + BigInt(offset)
      return hexToString(next.toString(16).padStart(range.dest.length, '0').slice(-range.dest.length))
    }
  }
  return undefined
}

/** Find the closing delimiter without treating escaped parentheses as nesting. */
function pdfLiteralEnd(stream, start) {
  let depth = 1
  for (let index = start; index < stream.length; index += 1) {
    const char = stream[index]
    if (char === '\\') index += 1
    else if (char === '(') depth += 1
    else if (char === ')' && --depth === 0) return index
  }
  return stream.length
}

function decodePdfLiteral(literal) {
  const escapes = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f' }
  const decoded = literal.replace(/\\(\r\n?|\n|[0-7]{1,3}|[\s\S]|$)|\r\n?/g, (_, escaped) => {
    if (escaped === undefined) return '\n'
    if (escaped === '' || escaped[0] === '\r' || escaped === '\n') return ''
    if (/^[0-7]/.test(escaped)) return String.fromCharCode(parseInt(escaped, 8) & 0xff)
    return escapes[escaped] ?? escaped
  })
  return Buffer.from(decoded, 'latin1')
}

function decodePdfHex(hex) {
  const clean = hex.replace(/\s+/g, '')
  return Buffer.from(clean.length % 2 === 0 ? clean : clean + '0', 'hex')
}

function bytesToText(bytes, maps) {
  if (maps.length === 0) return bytes.toString('latin1')
  const hex = bytes.toString('hex').toUpperCase()
  let text = ''
  for (let index = 0; index < bytes.length;) {
    let width = Math.min(4, bytes.length - index)
    let unmappedWidth = 1
    let mapped
    for (; width >= 1; width -= 1) {
      const key = hex.slice(index * 2, (index + width) * 2)
      const code = parseInt(key, 16)
      for (const map of maps) {
        mapped = map.chars.get(key) ?? lookupRange(map.ranges[width], code)
        if (mapped !== undefined) break
        if (map.spaces[width].some(range => code >= range.low && code <= range.high)) {
          unmappedWidth = Math.max(unmappedWidth, width)
        }
      }
      if (mapped !== undefined) break
    }
    text += mapped ?? (unmappedWidth === 1 ? String.fromCharCode(bytes[index]) : '\uFFFD')
    index += mapped === undefined ? unmappedWidth : width
  }
  return text
}

/** Emit only strings consumed by text operators and keep TJ fragments on one line. */
function extractTextOperators(stream, fonts, fallbacks) {
  const pieces = []
  const tokens = /%[^\r\n]*|\(|<[0-9a-f\s]*>|<<|>>|\[|\]|\/[^\s()<>\[\]{}/%]+|[^\s()<>\[\]{}/%]+/gi
  let operands = []
  let array
  let maps = fallbacks
  let insideText = false
  let match
  while ((match = tokens.exec(stream)) !== null) {
    const token = match[0]
    if (token[0] === '%') continue
    if (token === '(') {
      const start = tokens.lastIndex
      const end = pdfLiteralEnd(stream, start)
      if (insideText) (array ?? operands).push(decodePdfLiteral(stream.slice(start, end)))
      tokens.lastIndex = end + 1
    } else if (token === 'BT') {
      insideText = true
      operands = []
    } else if (!insideText) {
      continue
    } else if (token[0] === '<' && token !== '<<') {
      (array ?? operands).push(decodePdfHex(token.slice(1, -1)))
    } else if (token === '[') {
      array = []
    } else if (token === ']') {
      operands.push(array)
      array = undefined
    } else if (token[0] === '/' || /^[-+]?(?:\d|\.\d)/.test(token)) {
      if (!array) operands.push(token)
    } else if (!array) {
      const last = operands.at(-1)
      if (token === 'Tf') maps = fonts.get(operands.at(-2)) ?? fallbacks
      if (token === 'TJ' && Array.isArray(last)) {
        for (const bytes of last) pieces.push(bytesToText(bytes, maps))
      }
      if (token === "'" || token === '"' || token === 'T*' || token === 'ET' ||
          ((token === 'Td' || token === 'TD') && Number(last))) pieces.push('\n')
      if ((token === 'Tj' || token === "'" || token === '"') && Buffer.isBuffer(last)) {
        pieces.push(bytesToText(last, maps))
      }
      if (token === 'ET') insideText = false
      operands = []
    }
  }
  return pieces.join('').replace(/^\n+|\n+$/g, '')
}
