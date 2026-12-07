import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Read-only production identity check.
 * Requires an authenticated IBSTREAMING admin and Vercel Production.
 * Returns only the Mercado Pago seller ID and non-secret token metadata.
 */
export async function GET() {
  if (process.env.VERCEL_ENV !== 'production') {
    return NextResponse.json(
      { error: 'Esta verificação está disponível somente em Production.' },
      { status: 404, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const supabase = await createClient()
  const { data: { user }, error: authError } = await supabase.auth.getUser()

  if (authError || !user) {
    return NextResponse.json(
      { error: 'Autenticação necessária.' },
      { status: 401, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const { data: account, error: accountError } = await supabase
    .from('accounts')
    .select('role')
    .eq('id', user.id)
    .maybeSingle()

  if (accountError || account?.role !== 'admin') {
    return NextResponse.json(
      { error: 'Acesso restrito ao administrador.' },
      { status: 403, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const token = process.env.MP_ACCESS_TOKEN?.trim()
  if (!token) {
    return NextResponse.json(
      { error: 'Credencial de produção não configurada.' },
      { status: 503, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  const tokenIdentity = token.match(/^(APP_USR|TEST)-([0-9]+)-/)
  if (!tokenIdentity || tokenIdentity[1] !== 'APP_USR') {
    return NextResponse.json(
      { error: 'A credencial configurada não tem formato de produção.' },
      { status: 409, headers: { 'Cache-Control': 'no-store' } },
    )
  }

  try {
    const response = await fetch('https://api.mercadopago.com/users/me', {
      method: 'GET',
      cache: 'no-store',
      signal: AbortSignal.timeout(10000),
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
      },
    })

    if (!response.ok) {
      return NextResponse.json(
        {
          error: 'O Mercado Pago não validou a credencial.',
          mercadoPagoHttpStatus: response.status,
        },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    const seller = await response.json() as { id?: string | number }
    if (seller.id == null || !/^\\d+$/.test(String(seller.id))) {
      return NextResponse.json(
        { error: 'A API não retornou um ID de vendedor válido.' },
        { status: 502, headers: { 'Cache-Control': 'no-store' } },
      )
    }

    return NextResponse.json(
      {
        environment: 'production',
        credentialType: tokenIdentity[1],
        tokenClientId: tokenIdentity[2],
        sellerId: String(seller.id),
        readOnly: true,
      },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  } catch {
    return NextResponse.json(
      { error: 'Falha de comunicação com o Mercado Pago.' },
      { status: 502, headers: { 'Cache-Control': 'no-store' } },
    )
  }
}
