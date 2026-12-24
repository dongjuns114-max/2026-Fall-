import type { IncomingMessage, ServerResponse } from 'node:http'
import { handleWallet } from '../server/handlers.js'
import { serve } from '../server/http.js'

export default function handler(req: IncomingMessage, res: ServerResponse) {
  return serve(handleWallet, req, res, process.env, false)
}
