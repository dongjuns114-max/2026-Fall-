// Node 요청/응답과 처리 함수를 잇는다.
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { ApiResult } from './handlers.js'

type Handler = (body: unknown, authorization: string | undefined, env: Record<string, string | undefined>, isDev: boolean) => Promise<ApiResult>

async function readBody(req: IncomingMessage & { body?: unknown }): Promise<unknown> {
  if (req.body !== undefined) return typeof req.body === 'string' ? JSON.parse(req.body) : req.body
  const chunks: Buffer[] = []
  let size = 0
  for await (const c of req) {
    size += (c as Buffer).length
    if (size > 64 * 1024) throw new Error('too large')
    chunks.push(c as Buffer)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}')
}

export async function serve(
  handler: Handler,
  req: IncomingMessage & { body?: unknown },
  res: ServerResponse,
  env: Record<string, string | undefined>,
  isDev: boolean,
) {
  const send = ({ status, json }: ApiResult) => {
    res.statusCode = status
    res.setHeader('content-type', 'application/json; charset=utf-8')
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify(json))
  }
  if (req.method !== 'POST') return send({ status: 405, json: { error: 'POST만 지원합니다.' } })
  // 다른 사이트의 화면에서 몰래 호출하지 못하게 JSON 요청만 받는다.
  if (!String(req.headers['content-type'] ?? '').startsWith('application/json')) {
    return send({ status: 415, json: { error: 'JSON 요청만 지원합니다.' } })
  }
  let body: unknown
  try {
    body = await readBody(req)
  } catch {
    return send({ status: 400, json: { error: '요청 본문을 읽지 못했습니다.' } })
  }
  try {
    send(await handler(body, req.headers.authorization, env, isDev))
  } catch (e) {
    console.error(e)
    send({ status: 500, json: { error: '서버에서 처리하지 못했습니다.' } })
  }
}
