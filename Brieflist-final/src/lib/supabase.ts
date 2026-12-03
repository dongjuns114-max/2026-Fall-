import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// 설정이 없으면 null: 로그인 없이 이 기기에만 저장하는 모드.
export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null
