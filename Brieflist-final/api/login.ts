import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleLogin } from '../server/handlers.js'
import { serve } from '../server/http.js'

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return serve(handleLogin, req, res, process.env, false)
}
