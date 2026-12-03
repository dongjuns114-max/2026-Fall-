import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleAdmin } from '../server/handlers.js'
import { serve } from '../server/http.js'

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return serve(handleAdmin, req, res, process.env, false)
}
