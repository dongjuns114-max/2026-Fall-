import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'

// 로컬 개발에서도 배포 환경과 같은 /api 주소를 쓴다.
function devApi(env: Record<string, string>): Plugin {
  return {
    name: 'brieflist-dev-api',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        const route = req.url?.split('?')[0]
        const names: Record<string, string> = { '/api/collect': 'handleCollect', '/api/login': 'handleLogin', '/api/admin': 'handleAdmin', '/api/wallet': 'handleWallet' }
        if (!route || !names[route]) return next()
        const { serve } = await server.ssrLoadModule('/server/http.ts')
        const handlers = await server.ssrLoadModule('/server/handlers.ts')
        await serve(handlers[names[route]], req, res, { ...env, ...process.env }, true)
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react(), devApi(loadEnv(mode, process.cwd(), ''))],
}))

