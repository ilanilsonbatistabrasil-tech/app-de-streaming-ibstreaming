# Auditoria de permissões e caminhos de cobrança — IBSTREAMING

Data: 2026-12-10
Projeto Supabase: `idhtndbidzpwsnlqlbkz`
Branch Git: `improvements/mercadopago-integration`
Escopo: leitura do catálogo PostgreSQL, advisors Supabase e código versionado na branch Preview.

## Resultado executivo

Esta rodada confirmou que as três tabelas de cobrança têm RLS habilitado e não concedem SELECT/INSERT a `anon` ou `authenticated`. Os privilégios efetivos dessas tabelas são de `postgres` e `service_role`; as funções internas de cobrança que alteram estado também estão restritas a `service_role`. Portanto, o alerta do advisor `rls_enabled_no_policy` é informativo neste desenho de acesso, e não prova exposição pública.

As dez funções `SECURITY DEFINER` que o advisor sinaliza para `authenticated` foram enumeradas e suas definições inspecionadas. As funções de catálogo/perfil verificam o usuário e o perfil próprio; as funções administrativas de exclusão verificam sessão e papel admin; as funções de cobrança não estão entre essas dez e permanecem service-role-only.

**Mesmo assim, o IBSTREAMING ainda não está certificado para um novo deploy de produção.** Continuam pendentes as oito fontes históricas de migrations, ausência de ambiente Supabase isolado, proteção contra senhas comprometidas desativada e validação funcional/E2E completa. Esta rodada não alterou banco, código de aplicação, Mercado Pago ou produção.

## 1. Tabelas de cobrança: RLS e privilégios efetivos

As três tabelas abaixo têm `relrowsecurity = true`, nenhuma policy RLS e privilégios efetivos negados a `anon` e `authenticated`:

| Tabela | RLS | anon SELECT/INSERT | authenticated SELECT/INSERT | service_role |
|---|---|---|---|---|
| `billing_payments` | habilitado | negado | negado | permitido |
| `billing_subscriptions` | habilitado | negado | negado | permitido |
| `mercadopago_webhook_events` | habilitado | negado | negado | permitido |

A ACL expandida não mostrou concessão a `PUBLIC`, `anon` ou `authenticated`. Isso confirma que a ausência de policies não abre leitura/gravação pelo Data API para esses papéis, no estado observado. Não adicionar policies permissivas: o acesso é feito pelo cliente administrativo do servidor.

## 2. Cliente administrativo e rotas de cobrança

O arquivo `lib/supabase/admin.ts` importa `server-only` e cria o cliente privilegiado apenas a partir de variáveis de servidor (`IBSTREAMING_SUPABASE_SECRET_KEY`, `SUPABASE_SECRET_KEY` ou `SUPABASE_SERVICE_ROLE_KEY`). A chave não é marcada como `NEXT_PUBLIC_`.

Rotas verificadas na branch Preview:

- `app/api/billing/checkout/route.ts`: exige `VERCEL_ENV === production`, autentica a sessão com `supabase.auth.getUser()`, valida conta e plano, bloqueia conta admin e Premium já ativo; usa o cliente administrativo para as tabelas de cobrança. O fluxo usa credenciais reais e valida identidade da aplicação/vendedor do Mercado Pago. **Não foi chamado**.
- `app/api/billing/checkout/resume/route.ts`: retoma somente uma tentativa já registrada e não cria/cancela/paga uma assinatura; protegido para produção e sessão autenticada. **Não foi chamado**.
- `app/api/billing/webhook/route.ts`: protegido para produção, valida assinatura HMAC antes de processar evento, valida aplicação/vendedor/conta/plano/valor/moeda e usa RPCs de cobrança service-role-only. **Nenhum webhook foi enviado**.
- `app/api/billing/reconcile/route.ts`: protegido para produção e por `Authorization: Bearer CRON_SECRET`; chama reconciliação via cliente administrativo. **Não foi chamado**.

A implementação de `createAdminClient` está em módulo server-only. Esta revisão estática não substitui inspeção dos valores configurados em Vercel nem prova ausência de vazamento por todas as rotas do aplicativo.

## 3. Funções SECURITY DEFINER com EXECUTE para authenticated

Foram enumeradas as funções SECURITY DEFINER de `public` e testados privilégios efetivos. O advisor reporta dez funções executáveis por `authenticated`; nenhuma delas é executável por `anon` no estado observado:

| Função | Verificação observada na definição | Decisão |
|---|---|---|
| `can_play(profile,title,region,pin)` | exige que o perfil pertença a `auth.uid()`; valida direitos, região, datas, plano, perfil infantil e PIN 18+ | manter para RPC de playback; revisar testes de autorização |
| `get_catalog(profile,region,q,type)` | associa perfil e conta a `auth.uid()`; aplica direitos, plano e perfil infantil | manter para RPC de catálogo |
| `get_catalog_with_metadata(profile,region,q,type)` | mesmas verificações de dono do perfil/conta e direitos | manter para RPC de catálogo |
| `get_stream(profile,title,region,pin)` | delega a autorização a `can_play` antes de retornar URL | manter para playback; testar URLs e bloqueios |
| `is_admin()` | consulta o papel da conta cujo ID é `auth.uid()` | manter; retorna apenas booleano do próprio usuário |
| `owns_profile(profile)` | compara dono do perfil com `auth.uid()` | manter |
| `set_profile_pin(profile,pin)` | exige `owns_profile`, valida PIN numérico de 4–8 dígitos e grava hash | manter; testar perfil próprio/alheio |
| `has_premium_content_access()` | consulta somente a conta de `auth.uid()` e papel/plano próprios | manter; confirmar uso no frontend |
| `delete_title_admin(title)` | exige sessão e `is_admin()` antes de excluir relações/título | manter; teste administrativo em ambiente isolado |
| `delete_streaming_service_admin(service)` | exige sessão e `is_admin()` antes de excluir associações/serviço | manter; teste administrativo em ambiente isolado |

Não foi executado `REVOKE EXECUTE` em lote: isso poderia quebrar RPCs necessárias à aplicação. As funções `claim_mercadopago_webhook_event`, `record_mercadopago_payment`, `reconcile_mercadopago_account_entitlement` e `reconcile_all_mercadopago_entitlements` estão com execução efetiva apenas para `service_role`, e negada a `anon`/`authenticated`. Funções de trigger não são RPCs de cliente.

## 4. Advisors ainda ativos

O retorno atual do Supabase continua reportando:

- Proteção contra senhas comprometidas desativada (`auth_leaked_password_protection`).
- Dez SECURITY DEFINER executáveis por authenticated (revisadas acima; requerem testes de autorização, não revogação indiscriminada).
- Três tabelas RLS sem policies (acesso efetivo bloqueado para anon/authenticated conforme ACL conferida).
- Quatro tabelas com policies permissivas SELECT sobrepostas: `channel_schedule`, `channels`, `streaming_services`, `title_streaming_services`.
- Cinco índices classificados como não utilizados: `accounts_plan_id_idx`, `billing_subscriptions_plan_id_idx`, `mercadopago_webhook_events_status_received_idx`, `title_rights_min_plan_idx`, `title_streaming_services_service_idx`.

Nenhum índice ou policy foi removido. A sobreposição precisa ser comparada logicamente antes de consolidar políticas. A proteção contra senha comprometida requer alteração deliberada na configuração Auth e teste dos fluxos de senha; não foi ativada nesta auditoria.

## 5. Bloqueios de release não resolvidos

1. O histórico do banco contém 16 migrations, mas oito arquivos SQL originais continuam não localizados. Não inventar nem reaplicar SQL.
2. Não há branch Supabase isolada identificada. Criar uma branch de banco pode ter custo e exige resolver a divergência de migrations primeiro; nenhuma foi criada.
3. Não existe exportação/backup completo verificado de todos os objetos e ACLs para recuperação/reconstrução.
4. Não foram executados testes E2E completos de cadastro, login, autorização de catálogo/playback, PIN, limites de perfis, checkout real, assinatura, webhook, reembolso/chargeback e expiração.
5. A configuração Auth de proteção contra senha comprometida permanece desativada.
6. As branches Git `main` e Preview continuam divergentes. Não fazer merge/rebase automático.

## 6. Ações realizadas e não realizadas

**Realizadas:** consultas somente leitura ao catálogo PostgreSQL; leitura dos advisors; inspeção estática das rotas e helper administrativo na branch Preview; comparação de privilégios efetivos nas três tabelas de cobrança.

**Não realizadas:** nenhuma alteração no Supabase; nenhuma migration; nenhum grant/revoke; nenhuma policy/função/índice alterado; nenhuma mudança de Auth; nenhum teste de cobrança; nenhuma assinatura criada/cancelada/paga; nenhuma alteração no Mercado Pago; nenhuma alteração no catálogo, capas, vídeos, direitos, contas, perfis ou plano; nenhum merge em `main`; nenhum deploy de produção.

## Decisão

A auditoria de privilégios das tabelas de cobrança e a revisão estática das dez funções SECURITY DEFINER foram concluídas. O risco de acesso direto do cliente às três tabelas de cobrança não foi identificado nas ACLs atuais. Isso reduz um alerta do advisor, mas não elimina os bloqueios de release. O projeto permanece em Preview e **não deve ser declarado pronto para uma nova publicação de produção** até recuperar/reconciliar migrations, validar ambiente isolado, resolver a configuração Auth e concluir testes funcionais.
