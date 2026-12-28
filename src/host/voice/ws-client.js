import http from 'node:http'
import https from 'node:https'
import { createHash, randomBytes } from 'node:crypto'

const WEBSOCKET_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11'
const MAX_MESSAGE_BYTES = 16 * 1024 * 1024
const CLOSE_TIMEOUT_MS = 1000
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true })

/** RFC 6455 client for the voice adapters, using the same transport on Node 20 and 22. */
export class VoiceWebSocket extends EventTarget {
  #state = 'connecting'
  #request
  #socket
  #closeTimer
  #pending = Buffer.alloc(0)
  #fragments = []
  #fragmentBytes = 0
  #fragmentOpcode = 0

  constructor(endpoint, { headers = {} } = {}) {
    super()
    const url = new URL(endpoint)
    if (!['ws:', 'wss:'].includes(url.protocol) || url.username || url.password || url.hash) {
      throw new TypeError('WebSocket 端点必须为 ws:// 或 wss://，且不能包含用户信息或片段。')
    }
    const transport = url.protocol === 'wss:' ? https : http
    url.protocol = url.protocol === 'wss:' ? 'https:' : 'http:'
    const key = randomBytes(16).toString('base64')
    const accept = createHash('sha1').update(key + WEBSOCKET_GUID).digest('base64')
    this.#request = transport.request(url, {
      agent: false,
      headers: {
        ...headers,
        Upgrade: 'websocket',
        Connection: 'Upgrade',
        'Sec-WebSocket-Version': '13',
        'Sec-WebSocket-Key': key,
      },
    })
    this.#request
      .on('upgrade', (response, socket, head) => {
        this.#socket = socket
        socket.on('error', error => this.#fail(error))
        socket.on('close', () => {
          clearTimeout(this.#closeTimer)
          this.#emitClose(1006)
        })
        if (this.#state !== 'connecting') { socket.destroy(); return }
        const { headers } = response
        const upgraded = headers.upgrade?.toLowerCase() === 'websocket'
          && headers.connection?.split(',').some(token => token.trim().toLowerCase() === 'upgrade')
        if (response.statusCode !== 101 || !upgraded || headers['sec-websocket-accept'] !== accept
          || headers['sec-websocket-extensions'] !== undefined || headers['sec-websocket-protocol'] !== undefined) {
          this.#fail(new Error('WebSocket 握手响应无效。'))
          return
        }
        this.#state = 'open'
        socket.on('data', chunk => this.#receive(chunk))
        this.dispatchEvent(new Event('open'))
        if (head.length !== 0) this.#receive(head)
      })
      .on('response', response => {
        response.destroy()
        this.#fail(new Error(`WebSocket 握手返回 HTTP ${response.statusCode}`))
      })
      .on('error', error => this.#fail(error))
      .end()
  }

  send(data) {
    if (this.#state !== 'open') throw new Error('WebSocket 尚未连接或已关闭。')
    const text = typeof data === 'string'
    const payload = text ? Buffer.from(data, 'utf8') : Buffer.from(data)
    this.#writeFrame(text ? 1 : 2, payload)
  }

  close(code = 1000) {
    if (this.#state === 'connecting') {
      this.#request.destroy()
      this.#emitClose(1006)
    } else if (this.#state === 'open') {
      if (!validCloseCode(code)) throw new RangeError('WebSocket 关闭码无效。')
      const payload = Buffer.alloc(2)
      payload.writeUInt16BE(code)
      this.#startClose(payload)
    }
  }

  #writeFrame(opcode, payload) {
    const length = payload.length
    const lengthBytes = length < 126 ? 0 : length <= 0xffff ? 2 : 8
    const maskOffset = 2 + lengthBytes
    const frame = Buffer.allocUnsafe(maskOffset + 4 + length)
    frame[0] = 0x80 | opcode
    frame[1] = 0x80 | (lengthBytes === 0 ? length : lengthBytes === 2 ? 126 : 127)
    if (lengthBytes === 2) frame.writeUInt16BE(length, 2)
    if (lengthBytes === 8) frame.writeBigUInt64BE(BigInt(length), 2)
    const mask = randomBytes(4)
    mask.copy(frame, maskOffset)
    for (let i = 0; i < length; i++) frame[maskOffset + 4 + i] = payload[i] ^ mask[i % 4]
    this.#socket.write(frame)
  }

  #receive(chunk) {
    if (this.#state === 'closed') return
    this.#pending = this.#pending.length === 0 ? chunk : Buffer.concat([this.#pending, chunk])
    while (this.#pending.length >= 2 && this.#state !== 'closed') {
      const frame = this.#pending
      const fin = (frame[0] & 0x80) !== 0
      const opcode = frame[0] & 0x0f
      const control = opcode >= 8
      let length = frame[1] & 0x7f
      if ((frame[0] & 0x70) || (frame[1] & 0x80) || ![0, 1, 2, 8, 9, 10].includes(opcode)
        || (control && (!fin || length > 125))) {
        this.#protocolError()
        return
      }
      const lengthBytes = length < 126 ? 0 : length === 126 ? 2 : 8
      const offset = 2 + lengthBytes
      if (frame.length < offset) return
      if (lengthBytes === 2) length = frame.readUInt16BE(2)
      if (lengthBytes === 8) length = Number(frame.readBigUInt64BE(2))
      if ((lengthBytes === 2 && length < 126) || (lengthBytes === 8 && length <= 0xffff)) {
        this.#protocolError()
        return
      }
      if (length > MAX_MESSAGE_BYTES) {
        this.#protocolError(1009)
        return
      }
      if (frame.length < offset + length) return
      this.#pending = frame.subarray(offset + length)
      this.#handleFrame(fin, opcode, frame.subarray(offset, offset + length))
    }
  }

  #handleFrame(fin, opcode, payload) {
    if (opcode === 8) { this.#handleClose(payload); return }
    if (opcode === 9) { this.#writeFrame(10, payload); return }
    if (opcode === 10 || this.#state !== 'open') return

    if ((opcode === 0) !== (this.#fragmentOpcode !== 0)) {
      this.#protocolError()
      return
    }
    if (!fin || opcode === 0) {
      if (opcode !== 0) this.#fragmentOpcode = opcode
      this.#fragmentBytes += payload.length
      if (this.#fragmentBytes > MAX_MESSAGE_BYTES) { this.#protocolError(1009); return }
      if (payload.length !== 0) this.#fragments.push(payload)
      if (!fin) return
      opcode = this.#fragmentOpcode
      payload = Buffer.concat(this.#fragments, this.#fragmentBytes)
      this.#fragments = []
      this.#fragmentBytes = 0
      this.#fragmentOpcode = 0
    }
    let data = payload
    if (opcode === 1) {
      try { data = utf8.decode(payload) } catch { this.#protocolError(1007); return }
    }
    this.dispatchEvent(new MessageEvent('message', { data }))
  }

  #handleClose(payload) {
    const code = payload.length >= 2 ? payload.readUInt16BE(0) : 1005
    if (payload.length === 1 || (payload.length !== 0 && !validCloseCode(code))) {
      this.#protocolError()
      return
    }
    let reason
    try { reason = utf8.decode(payload.subarray(2)) } catch { this.#protocolError(1007); return }
    if (this.#state === 'open') this.#startClose(payload)
    this.#socket.end()
    this.#emitClose(code, reason)
  }

  #startClose(payload) {
    this.#state = 'closing'
    this.#writeFrame(8, payload)
    this.#closeTimer = setTimeout(() => this.#socket.destroy(), CLOSE_TIMEOUT_MS)
    this.#closeTimer.unref()
  }

  #protocolError(code = 1002) {
    this.close(code)
    this.#socket.end()
    this.#emitClose(code, 'WebSocket 帧不符合协议。')
  }

  #fail(error) {
    if (this.#state === 'closed') return
    this.dispatchEvent(Object.assign(new Event('error'), { error }))
    this.#socket?.destroy()
    this.#request.destroy()
    this.#emitClose(1006)
  }

  #emitClose(code, reason = '') {
    if (this.#state === 'closed') return
    this.#state = 'closed'
    this.#pending = Buffer.alloc(0)
    this.#fragments = []
    this.dispatchEvent(Object.assign(new Event('close'), { code, reason }))
  }
}

function validCloseCode(code) {
  return Number.isInteger(code) && ((code >= 1000 && code <= 1014 && ![1004, 1005, 1006].includes(code))
    || (code >= 3000 && code <= 4999))
}
