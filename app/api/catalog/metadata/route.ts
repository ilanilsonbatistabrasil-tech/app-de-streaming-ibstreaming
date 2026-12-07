import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

/**
 * Return catalog artwork and synopsis only for titles already visible to the
 * authenticated user's selected profile. The profile-scoped get_catalog RPC
 * is the authority for ownership, regional rights, availability and age rules.
 */
export async function GET(request: Request) {
  const profileId = new URL(request.url).searchParams.get('profileId')

  if (!profileId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(profileId)) {
    return NextResponse.json({ error: 'Perfil inválido.' }, { status: 400 })
  }

  try {
    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()

    if (authError || !user) {
      return NextResponse.json({ error: 'Autenticação necessária.' }, { status: 401 })
    }

    const { data: account, error: accountError } = await supabase
      .from('accounts')
      .select('role,plan_id')
      .eq('id', user.id)
      .maybeSingle()

    if (accountError || (!account || (account.role !== 'admin' && account.plan_id !== 'premium'))) {
      return NextResponse.json({ error: 'Acesso ao catálogo requer Premium ativo.' }, { status: 403 })
    }

    const { data: visibleTitles, error: catalogError } = await supabase.rpc('get_catalog', {
      p_profile: profileId,
      p_region: 'BR',
      p_q: null,
      p_type: null,
    })

    if (catalogError) {
      console.error('[IBStreaming catalog metadata] Profile catalog check failed:', catalogError.message)
      return NextResponse.json({ error: 'Não foi possível validar o catálogo do perfil.' }, { status: 403 })
    }

    const titleIds = (visibleTitles ?? []).map((item: { id: number }) => item.id)
    if (titleIds.length === 0) {
      return NextResponse.json([], { headers: { 'Cache-Control': 'private, no-store' } })
    }

    const admin = createAdminClient()
    const { data, error } = await admin
      .from('title_catalog_metadata')
      .select('title_id,synopsis,poster_url')
      .in('title_id', titleIds)

    if (error) {
      console.error('[IBStreaming catalog metadata] Metadata lookup failed:', error.message)
      return NextResponse.json({ error: 'Não foi possível carregar os detalhes do catálogo.' }, { status: 500 })
    }

    return NextResponse.json(data ?? [], {
      headers: { 'Cache-Control': 'private, no-store, max-age=0' },
    })
  } catch (error) {
    console.error('[IBStreaming catalog metadata] Request failed:', error instanceof Error ? error.message : 'unknown')
    return NextResponse.json({ error: 'Não foi possível carregar os detalhes do catálogo.' }, { status: 500 })
  }
}
