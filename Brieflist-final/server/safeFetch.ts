// 사용자가 등록한 주소를 서버가 대신 읽으므로, 내부망 접근(SSRF)을 막는다.
// http/https 기본 포트만 허용하고, 연결 시점에 해석된 IP가 사설·예약 대역이면 끊는다(DNS 바꿔치기 대비).
import { lookup as dnsLookup, type LookupAddress, type LookupOptions } from 'node:dns'
import http from 'node:http'
import https from 'node:https'
import { BlockList, isIP } from 'node:net'

const blocked = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12],
  ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24],
  ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
] as const) blocked.addSubnet(net, bits, 'ipv4')
// IPv6는 공인 대역(2000::/3)만 허용한다.
const publicV6 = new BlockList()
publicV6.addSubnet('2000::', 3, 'ipv6')

export function isBlockedAddress(ip: string): boolean {
  const v = isIP(ip)
  if (v === 4) return blocked.check(ip, 'ipv4')
  if (v === 6) return !publicV6.check(ip, 'ipv6')
  return true
}

export function parseFeedUrl(raw: string): URL {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    throw new Error('주소 형식이 올바르지 않습니다.')
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('http 또는 https 주소만 사용할 수 있습니다.')
  if (url.port || url.username || url.password) throw new Error('포트나 계정 정보가 포함된 주소는 사용할 수 없습니다.')
  const host = url.hostname.replace(/^\[|\]$/g, '')
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('내부 주소는 사용할 수 없습니다.')
  }
  if (isIP(host) && isBlockedAddress(host)) throw new Error('내부 주소는 사용할 수 없습니다.')
  return url
}

type LookupCallback = (err: NodeJS.ErrnoException | null, address: string | LookupAddress[], family?: number) => void

function safeLookup(hostname: string, options: LookupOptions, callback: LookupCallback) {
  dnsLookup(hostname, { ...options, all: true }, (err, list) => {
    if (err) return callback(err, [])
    if (!list.length || list.some((a) => isBlockedAddress(a.address))) return callback(new Error('내부 주소는 사용할 수 없습니다.'), [])
    if (options.all) return callback(null, list)
    callback(null, list[0].address, list[0].family)
  })
}

const MAX_BYTES = 2 * 1024 * 1024
const TIMEOUT_MS = 8000
const MAX_REDIRECTS = 3

export async function safeFetch(raw: string, redirects = 0): Promise<{ body: Buffer; contentType: string }> {
  const url = parseFeedUrl(raw)
  const client = url.protocol === 'https:' ? https : http
  return new Promise((resolve, reject) => {
    const req = client.get(
      url,
      {
        lookup: safeLookup as never,
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { 'user-agent': 'Brieflist/1.0 (RSS reader)', accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml, */*;q=0.5' },
      },
      (res) => {
        const status = res.statusCode ?? 0
        if (status >= 300 && status < 400 && res.headers.location) {
          res.resume()
          if (redirects >= MAX_REDIRECTS) return reject(new Error('주소 이동이 너무 많습니다.'))
          return resolve(safeFetch(new URL(res.headers.location, url).toString(), redirects + 1))
        }
        if (status !== 200) {
          res.resume()
          return reject(new Error(`매체 서버가 ${status} 응답을 보냈습니다.`))
        }
        const chunks: Buffer[] = []
        let size = 0
        res.on('data', (c: Buffer) => {
          size += c.length
          if (size > MAX_BYTES) req.destroy(new Error('응답이 너무 큽니다.'))
          else chunks.push(c)
        })
        res.on('end', () => resolve({ body: Buffer.concat(chunks), contentType: String(res.headers['content-type'] ?? '') }))
        res.on('error', reject)
      },
    )
    req.on('error', (e) => reject(e.name === 'AbortError' ? new Error('응답 시간이 초과됐습니다.') : e))
  })
}
