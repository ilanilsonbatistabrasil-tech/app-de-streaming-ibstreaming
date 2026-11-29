import { createServerClient } from '@supabase/ssr'
import { NextRequest, NextResponse } from 'next/server'
import { supabaseAnonKey, supabaseUrl } from '@/lib/supabase/config'

export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl
  const code = searchParams.get('code')
  const requestedNext = searchParams.get('next') ?? '/'
  const next = requestedNext.startsWith('/') && !requestedNext.startsWith('//') ? requestedNext : '/'

  if (!code) {
    return NextResponse.redirect(new URL('/?auth=callback_error', origin))
  }

  // Keep the PKCE verifier from the incoming request and write the new
  // Supabase session cookies onto the exact redirect response returned below.
  const response = NextResponse.redirect(new URL(next, origin))
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: { secure: process.env.NODE_ENV === 'production' },
    cookies: {
      getAll() {
        return request.cookies.getAll()
      },
      setAll(cookiesToSet) {
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options)
        })
      },
    },
  })

  const { error } = await supabase.auth.exchangeCodeForSession(code)

  if (error) {
    // Keep details in server logs only; never expose auth tokens or verifier data.
    console.error('[IBStreaming auth callback] Code exchange failed:', error.code ?? error.name)
    return NextResponse.redirect(new URL('/?auth=callback_error', origin))
  }

  return response
}
