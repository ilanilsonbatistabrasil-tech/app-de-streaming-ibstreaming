import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { supabaseAnonKey, supabaseUrl } from './config'

export async function updateSession(request: NextRequest) {
  let response = NextResponse.next({ request })

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: { secure: process.env.NODE_ENV === 'production' },
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet, headers) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value))

        response = NextResponse.next({ request })

        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })

        // Preserve Supabase SSR cache headers when auth cookies are refreshed.
        if (headers) {
          Object.entries(headers).forEach(([name, value]) => {
            response.headers.set(name, value)
          })
        }
      },
    },
  })

  // Validate/refresh the cookie-backed session and forward refreshed cookies.
  await supabase.auth.getClaims()

  return response
}
