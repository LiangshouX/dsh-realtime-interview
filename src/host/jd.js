/**
 * Fetching a job description from a link — with an honest failure path.
 *
 * **为什么要有"失败"这条路。**
 * 招聘站点的页面结构千差万别，多数还带反爬、登录墙和前端渲染。
 * 一个"假装抓到了"的插件比没有这个功能更糟糕：面试官拿着一份空 JD 开场，
 * 整场面试的针对性都没了。所以这里的契约是：
 *
 *   - 抓到了 → 返回正文 + 提取出的岗位名/职责/要求分段；
 *   - 抓不到 → **如实说抓不到，并给出手动兜底的下一步**（粘贴文本 / 上传文件）。
 *
 * 永远不要返回空正文当成功。
 */
import dns from 'node:dns/promises'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP } from 'node:net'
import { pipeline } from 'node:stream/promises'
import { createBrotliDecompress, createInflate, createGunzip } from 'node:zlib'
import { extractTextFromHtml, splitJobDescription } from './html.js'

/** Content types we can turn into text. */
const TEXTUAL_TYPES = /text\/html|text\/plain|application\/json|text\/xml/i
const MAX_REDIRECTS = 5
const MAX_BODY_BYTES = 2 * 1024 * 1024
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308])
const DECODERS = new Map([
  ['gzip', createGunzip], ['x-gzip', createGunzip], ['deflate', createInflate], ['br', createBrotliDecompress],
])
const blocked = new BlockList()
for (const [address, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8],
  ['168.63.129.16', 32], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['224.0.0.0', 3],
]) blocked.addSubnet(address, bits)
// Exclude transition prefixes that can forward traffic to an embedded IPv4 address.
blocked.addSubnet('2001::', 32, 'ipv6')
blocked.addSubnet('2002::', 16, 'ipv6')
const ipv6GlobalUnicast = new BlockList()
ipv6GlobalUnicast.addSubnet('2000::', 3, 'ipv6')

function isPublicAddress(address) {
  const family = isIP(address)
  if (family === 4) return !blocked.check(address)
  return family === 6 && ipv6GlobalUnicast.check(address, 'ipv6') && !blocked.check(address, 'ipv6')
}

function requestOnce(url, addresses, signal) {
  return new Promise((resolve, reject) => {
    const transport = url.protocol === 'https:' ? https : http
    const request = transport.get(url, {
      agent: false,
      signal,
      // Dial only the vetted DNS results, while preserving Host and TLS hostname verification.
      lookup: (_hostname, options, callback) => {
        if (options.all) callback(null, addresses)
        else callback(null, addresses[0].address, addresses[0].family)
      },
      headers: {
        // Some job boards serve a stripped page to unknown agents.
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Accept-Encoding': 'gzip, deflate, br',
      },
    }, resolve)
    request.once('error', reject)
  })
}

async function* limitBody(source) {
  let bytes = 0
  for await (const chunk of source) {
    bytes += chunk.length
    if (bytes > MAX_BODY_BYTES) throw new Error('页面响应超过 2 MB 上限')
    yield chunk
  }
}

async function readBody(response, signal) {
  if (Number(response.headers['content-length']) > MAX_BODY_BYTES) {
    response.destroy()
    throw new Error('页面响应超过 2 MB 上限')
  }
  const encodings = (response.headers['content-encoding'] ?? '').toLowerCase().split(',')
    .map(value => value.trim()).filter(value => value !== '' && value !== 'identity').reverse()
  if (encodings.some(encoding => !DECODERS.has(encoding))) {
    response.destroy()
    throw new Error('页面使用了不支持的内容编码')
  }
  const stages = [response, limitBody]
  for (const encoding of encodings) stages.push(DECODERS.get(encoding)(), limitBody)
  return pipeline(...stages, async source => {
    const decoder = new TextDecoder()
    let body = ''
    for await (const chunk of source) body += decoder.decode(chunk, { stream: true })
    return body + decoder.decode()
  }, { signal })
}

async function fetchWithRedirects(url, signal) {
  // The native HTTP clients expose redirects directly (equivalent to redirect: 'manual').
  for (let hop = 0; ; hop += 1) {
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      throw new Error(`不支持的协议：${url.protocol}（只接受 http/https）`)
    }
    if (url.username || url.password) throw new Error('网址不能包含用户名或密码')
    const host = url.hostname.replace(/^\[|\]$/g, '')
    const family = isIP(host)
    const addresses = family ? [{ address: host, family }] : await dns.lookup(host, { all: true })
    signal.throwIfAborted()
    if (addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
      throw new Error('JD 链接只能访问公网地址')
    }

    const response = await requestOnce(url, addresses, signal)
    const status = response.statusCode
    const location = response.headers.location
    if (REDIRECT_STATUSES.has(status) && location) {
      response.destroy()
      if (hop === MAX_REDIRECTS) throw new Error('页面重定向超过 5 跳')
      url = new URL(location, url)
      continue
    }
    if (status < 200 || status >= 300) {
      response.destroy()
      return { status }
    }
    const body = await readBody(response, signal)
    return { status, contentType: response.headers['content-type'] ?? '', body }
  }
}

async function fetchRaw(url, timeoutMs) {
  const controller = new AbortController()
  let timer
  const deadline = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort()
      reject(controller.signal.reason)
    }, timeoutMs)
  })
  try {
    return await Promise.race([fetchWithRedirects(url, controller.signal), deadline])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Fetch a job description.
 *
 * @param {string} url the job link
 * @param {object} options
 * @param {number} options.timeoutMs
 * @param {number} options.maxChars
 * @returns {Promise<{ok: true, url: string, title: string, text: string, sections: object} | {ok: false, url: string, error: string, hint: string}>}
 */
export async function fetchJobDescription(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? 15000
  const maxChars = options.maxChars ?? 20000
  const hint = '抓取没成功。可以直接把 JD 正文粘贴进来，或上传纯文本文件（.txt / .md）——两种都能用，插件会自动接着往下走。'

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    return { ok: false, url, error: '这不是一个合法的 URL', hint }
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, url, error: `不支持的协议：${parsed.protocol}（只接受 http/https）`, hint }
  }

  let raw
  try {
    raw = await fetchRaw(parsed, timeoutMs)
  } catch (error) {
    const message = error && error.name === 'AbortError'
      ? `请求超时（${timeoutMs}ms）`
      : `请求失败：${error && error.message ? error.message : String(error)}`
    return { ok: false, url, error: message, hint }
  }

  if (raw.status < 200 || raw.status >= 300) {
    return { ok: false, url, error: `HTTP ${raw.status}`, hint }
  }

  const looksHtml = TEXTUAL_TYPES.test(raw.contentType) || /<\/?[a-z][\s\S]*>/i.test(raw.body)
  if (!looksHtml) {
    const text = raw.body.trim().slice(0, maxChars)
    if (text === '') {
      return { ok: false, url, error: '页面是空的', hint }
    }
    return { ok: true, url, title: '', text, sections: splitJobDescription(text) }
  }

  const extracted = extractTextFromHtml(raw.body)
  const text = extracted.text.trim().slice(0, maxChars)
  if (text.length < 40) {
    // 多半是登录墙、验证码页，或者正文完全由前端渲染。
    return {
      ok: false,
      url,
      error: `页面正文太少（${text.length} 字），多半是登录墙、验证码或前端渲染`,
      hint,
    }
  }
  return {
    ok: true,
    url,
    title: extracted.title,
    text,
    sections: splitJobDescription(text),
  }
}
