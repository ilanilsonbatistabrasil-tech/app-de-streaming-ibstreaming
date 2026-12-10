# Reconciliação de migrations do Supabase — IBSTREAMING

Data da auditoria: 2026-12-10  
Projeto Supabase: `idhtndbidzpwsnlqlbkz`  
Branch de referência: `improvements/mercadopago-integration`

## Escopo e segurança

Este documento registra uma comparação somente leitura entre o histórico de migrations do Supabase de produção, os arquivos versionados em `main` e os arquivos da branch Preview.

**Nenhuma migration foi aplicada, reparada ou removida.** Nenhum dado, usuário, perfil, plano, credencial, cobrança ou assinatura foi alterado. Não executar este documento como SQL.

## Resultado do histórico real do Supabase

O schema `supabase_migrations.schema_migrations` e a ferramenta de listagem do Supabase retornaram os mesmos 16 registros:

| Versão registrada | Nome registrado | Correspondência encontrada no Git |
|---|---|---|
| 20261129031807 | tighten_public_table_privileges | Arquivo-fonte não localizado em `main` nem na branch Preview atual |
| 20261129032031 | optimize_rls_and_foreign_key_indexes | Arquivo-fonte não localizado em `main` nem na branch Preview atual |
| 20261201003340 | restore_admin_catalog_table_access | Arquivo-fonte não localizado em `main` nem na branch Preview atual |
| 20261201005147 | admin_delete_title | A função atual corresponde ao conteúdo de `202611300001_admin_delete_title.sql` na branch Preview; versão/nome não coincidem |
| 20261201005949 | admin_delete_streaming_service | Arquivo-fonte não localizado; definição da função atual foi recuperada do banco |
| 20261201010813 | ibstreaming_single_premium_plan | Arquivo-fonte não localizado; o estado atual contém somente o plano Premium |
| 20261201202108 | mercadopago_billing_foundation | Conteúdo correspondente em `202612010001_mercadopago_billing_foundation.sql`; versão registrada diferente |
| 20261201202222 | billing_one_open_subscription | Conteúdo correspondente em `202612010002_billing_one_open_subscription.sql`; versão registrada diferente |
| 20261205012729 | remove_legacy_mercadopago_tables | Arquivo-fonte não localizado; não reconstruir nem reaplicar por suposição |
| 20261205025922 | restore_mercadopago_billing_tables | Correspondência exata em `20261205025922_restore_mercadopago_billing_tables.sql` |
| 20261205042912 | grant_service_role_select_accounts | Arquivo-fonte não localizado; concessão SELECT a `service_role` confirmada no estado atual |
| 20261205043208 | grant_service_role_select_plans | Arquivo-fonte não localizado; concessão SELECT a `service_role` confirmada no estado atual |
| 20261206164331 | premium_live_access_admin_playback_fix | Estado das funções/políticas corresponde ao propósito de `202612010003_premium_live_access.sql`; versão registrada diferente |
| 20261207020713 | harden_mercadopago_production_billing | Estado atual corresponde aos componentes principais de `20261206220000_harden_mercadopago_production_billing.sql`, que está em `main`, não na branch Preview |
| 20261208030222 | profile_scoped_catalog_metadata | Correspondência exata em `20261208030222_profile_scoped_catalog_metadata.sql` |
| 20261208030259 | index_billing_subscriptions_plan_id | Correspondência exata em `20261208030259_index_billing_subscriptions_plan_id.sql` |

Observação: uma correspondência de função, índice ou estado de tabela confirma o estado observado, mas não prova que o SQL histórico original era idêntico. Para os arquivos ausentes, o SQL original não foi recuperado e não deve ser inventado.

## Diferenças entre branches

Na leitura dos diretórios de migrations:

- Branch Preview `improvements/mercadopago-integration`: 14 arquivos.
- Branch `main`: 8 arquivos.
- As branches estão divergentes: Preview 149 commits à frente e 52 atrás de `main`.
- O arquivo de hardening do Mercado Pago está em `main`, mas não está no diretório atual da branch Preview.
- O histórico de produção contém 16 migrations; a contagem de arquivos Git não é equivalente à contagem do histórico aplicado.

**Não fazer merge automático, rebase automático, reset de migrations nem aplicar novamente arquivos que já possuem efeitos no banco.**

## Estado de produção conferido

- Tabelas de cobrança existentes: `billing_subscriptions`, `billing_payments`, `mercadopago_webhook_events`.
- RLS habilitado nas tabelas públicas conferidas.
- Funções de reconciliação, registro de pagamento e claim de webhook estão restritas a `service_role`.
- `provider_updated_at` existe em `billing_payments`.
- Índice `billing_subscriptions_plan_id_idx` existe.
- Há dois índices únicos parciais sobre tentativas de assinatura:
  - `billing_subscriptions_one_open_per_account_idx`: pending, authorized, paused.
  - `billing_subscriptions_one_live_per_account`: pending, authorized, paused, past_due.
  O segundo cobre um conjunto maior de estados. O primeiro parece redundante, mas nenhum índice deve ser removido sem validar o código, consultas e integridade dos dados.
- Plano: somente `premium`, R$ 37,99, 3 telas, 4K, sem anúncios.
- Conta administrativa preservada com `role = admin` e `plan_id = NULL`. Isso é intencional: a função de acesso operacional reconhece o papel admin; não atribuir Premium à conta administrativa.
- Nenhuma assinatura ou pagamento consta como criado nesta auditoria.

## Alertas de segurança observados

1. A proteção do Supabase Auth contra senhas comprometidas está desativada. Ativar pelo painel Auth somente após validar a experiência de login e recuperação.
2. O linter do Supabase reporta 10 funções `SECURITY DEFINER` executáveis por `authenticated`. As funções inspecionadas incluem verificações internas de usuário/perfil/admin. Não revogar permissões em lote: algumas são RPCs necessárias à aplicação.
3. As funções administrativas de exclusão verificam `auth.uid()` e `is_admin()`; a política de atualização de contas e os privilégios de coluna não concedem ao usuário comum alteração de `plan_id`.

## Sequência segura recomendada

1. **Congelar o histórico atual como referência:** guardar a lista dos 16 registros e os esquemas/definições atuais, sem executar DDL.
2. **Recuperar fontes históricas ausentes:** procurar snapshots/backup, commits antigos, logs de implantação e histórico do projeto para as migrations sem arquivo. Não reconstruir SQL original por adivinhação.
3. **Validar o estado atual contra cada intenção:** privilégios, RLS, índices, constraints, funções, triggers e políticas. Marcar cada item como confirmado, parcial ou sem evidência.
4. **Preparar uma baseline versionada separada:** somente depois de recuperar as fontes e comparar o schema completo. A baseline deve representar o estado existente, não reaplicar mudanças históricas.
5. **Testar em ambiente isolado/Preview:** validar login, criação de conta sem Premium automático, admin sem alteração de papel/plano, acesso Premium após confirmação real, expiração/revogação e webhooks idempotentes. Não gerar cobrança real para teste técnico.
6. **Revisão final antes de produção:** apresentar o diff exato e obter autorização explícita antes de qualquer migration ou alteração de configuração de segurança.

## Limites desta execução

Este commit contém apenas documentação de auditoria na branch Preview. Não altera `main`, não promove nem implanta em produção e não aplica migrations. O push na branch pode disparar automaticamente um build/deployment Preview no Vercel; esse build foi verificado separadamente. O banco Supabase não foi modificado.


## Recuperação adicional de fonte histórica — 2026-12-10

Foi localizado no histórico GitHub o commit `6db377d815a051000d047ae9646987ddba59039f`, que adicionou o arquivo completo `supabase/migrations/20261206220000_harden_mercadopago_production_billing.sql` (142 linhas). O commit anterior `58ad734dd98b30eb22b03c23004be1da2b0d5ae8` contém a versão inicial de 107 linhas; o commit de sequência corrigida contém a versão expandida de 142 linhas. O commit `23cae35efbeffa48d3cde602272d012a53c4b803` removeu a versão de nome/ordem antiga.

Links de auditoria:
- [Versão final de 142 linhas](https://github.com/ilanilsonbatistabrasil-tech/app-de-streaming-ibstreaming/commit/6db377d815a051000d047ae9646987ddba59039f)
- [Versão inicial de 107 linhas](https://github.com/ilanilsonbatistabrasil-tech/app-de-streaming-ibstreaming/commit/58ad734dd98b30eb22b03c23004be1da2b0d5ae8)
- [Remoção da versão antiga](https://github.com/ilanilsonbatistabrasil-tech/app-de-streaming-ibstreaming/commit/23cae35efbeffa48d3cde602272d012a53c4b803)

A versão final documenta a constraint de status, índice parcial de assinaturas ativas, claim atômico de webhook e funções de reconciliação de entitlement, com execução restrita a `service_role`. O arquivo está em `main`, não na branch Preview. Sua localização histórica foi confirmada; isso não autoriza copiá-lo ou aplicá-lo novamente. O registro de produção `20261207020713` foi comparado com o estado atual e com essa fonte, mas a equivalência exata de todo o SQL aplicado ainda requer prova independente.

**Resultado atualizado:** a fonte de hardening foi recuperada do histórico Git, mas as oito migrations listadas como sem fonte na tabela principal continuam sem fonte original identificada. Nenhuma migration foi aplicada ou alterada nesta etapa.


## Segunda rodada de recuperação e inventário do schema — 2026-12-10

### Busca por fontes históricas

Foram feitas buscas adicionais no histórico de commits, código indexado, branches e pull requests do repositório para os oito nomes sem arquivo original:

- `tighten_public_table_privileges`
- `optimize_rls_and_foreign_key_indexes`
- `restore_admin_catalog_table_access`
- `admin_delete_streaming_service`
- `ibstreaming_single_premium_plan`
- `remove_legacy_mercadopago_tables`
- `grant_service_role_select_accounts`
- `grant_service_role_select_plans`

Nenhum commit/arquivo contendo o SQL original desses oito nomes foi localizado nesta rodada. A função `delete_streaming_service_admin(bigint)` foi confirmada no catálogo atual do banco, mas isso não recupera o arquivo SQL original. A busca também confirmou que o hardening de produção do Mercado Pago está no histórico Git de `main`; não foi copiado para esta branch.

### Inventário somente leitura do schema atual

Consulta ao catálogo PostgreSQL de produção retornou:

| Objeto | Quantidade / estado |
|---|---:|
| Tabelas públicas | 16 |
| Tabelas com RLS habilitado | 16 de 16 |
| Tabelas com FORCE ROW LEVEL SECURITY | 0 |
| Políticas RLS públicas | 18 |
| Índices | 35 |
| Constraints | 57 |
| Triggers | 2 |
| Funções no schema public | 18 |
| Funções SECURITY DEFINER no schema public | 17 |

As duas triggers encontradas são `accounts_prevent_client_plan_change` e `profiles_limit`. A função `prevent_client_plan_change()` impede que o cliente altere diretamente `plan_id`; as políticas de conta limitam leitura/atualização ao próprio usuário ou ao administrador, conforme a política correspondente. As funções críticas de cobrança e webhook permanecem separadas do acesso direto do cliente e têm execução controlada por privilégios já conferidos anteriormente.

A consulta de grants identificou privilégios de tabela para `authenticated` em várias tabelas, mas a autorização efetiva também depende das políticas RLS. Não se deve remover grants ou mudar policies em lote sem mapear chamadas do frontend e endpoints server-side. O inventário não é uma exportação integral de DDL nem substitui backup/snapshot.

### Classificação desta rodada

- **Confirmado no estado atual:** RLS habilitado nas 16 tabelas públicas; 18 policies, 35 índices, 57 constraints, 2 triggers; funções e grants consultados no catálogo.
- **Parcial:** propósitos de algumas migrations podem ser associados ao estado atual (ex.: função de exclusão de serviço, plano Premium único, grants SELECT de `service_role`), mas o SQL original não foi recuperado.
- **Sem evidência histórica:** os oito arquivos-fonte acima continuam ausentes; não foram reconstruídos por inferência.

### Próximo bloqueio para baseline

Ainda não é seguro criar uma baseline executável: faltam os oito SQL originais e uma exportação/backup consistente do schema completo, incluindo definições de funções, políticas, grants, extensões e objetos fora de `public`. O inventário acima é somente leitura e serve como mapa de validação, não como baseline de restauração.

Nenhuma migration, grant, policy, função, tabela, índice ou dado foi alterado nesta rodada. Nenhuma branch de banco Supabase foi criada; o projeto continua sem branch de desenvolvimento isolada identificada.


## Terceira rodada: verificação final do deploy e advisors — 2026-12-10

### Vercel Preview

O deployment `dpl_7Y5GXjn9MdVTrVJuZALZb51XTL9D` foi consultado novamente e está em estado **READY**.

- Projeto: `app-de-streaming-ibstreaming`
- Branch: `improvements/mercadopago-integration`
- Commit: `f9ef6e59a9c050f6f8975a8e06ff436e4d5f0c01`
- URL: https://app-de-streaming-ibstreaming-4x0jua3b4-ilanilson.vercel.app
- Alias Preview: https://app-de-streaming-ibstreaming-git-improvements-d42e47-ilanilson.vercel.app

Este é somente um deployment Preview. Nenhuma promoção para produção foi realizada.

### Estado do projeto Supabase

O projeto `idhtndbidzpwsnlqlbkz` respondeu como `ACTIVE_HEALTHY`, PostgreSQL 17.12.0.000. A listagem confirmou os mesmos 16 registros de migrations descritos acima.

### Advisors de segurança

O advisor de segurança atual reportou:

1. **Sem políticas RLS em três tabelas de cobrança:** `billing_payments`, `billing_subscriptions` e `mercadopago_webhook_events`. RLS está habilitado nessas tabelas, mas não há policies. Isso não prova exposição pública por si só: é necessário validar os grants e o caminho de acesso server-side/service_role. Não criar policies permissivas nem alterar os grants sem confirmar o modelo de acesso.
2. **Dez funções SECURITY DEFINER executáveis por authenticated:** o linter inclui RPCs de catálogo/reprodução/perfil e funções administrativas. As definições consultadas de `can_play`, `get_catalog`, `get_catalog_with_metadata`, `get_stream`, `is_admin`, `owns_profile`, `set_profile_pin`, `delete_title_admin` e `delete_streaming_service_admin` mostram verificações internas de identidade, perfil ou administrador em seus caminhos relevantes. Isso não substitui uma revisão individual de cada RPC e seus argumentos. Não revogar EXECUTE em lote, pois isso pode quebrar funções legítimas da aplicação.
3. **Proteção contra senhas comprometidas desativada** no Supabase Auth. Recomenda-se ativar pelo painel depois de avaliar o fluxo de login e recuperação, sem fazer essa alteração automaticamente nesta auditoria.

### Advisors de performance

- Cinco índices foram sinalizados como não utilizados: `title_rights_min_plan_idx`, `title_streaming_services_service_idx`, `accounts_plan_id_idx`, `mercadopago_webhook_events_status_received_idx` e `billing_subscriptions_plan_id_idx`.
- Quatro tabelas têm políticas permissivas sobrepostas para SELECT: `channel_schedule`, `channels`, `streaming_services` e `title_streaming_services`.

Os avisos de índice não justificam remoção automática: o banco pode ter pouco tráfego/histórico de estatísticas, e alguns índices são importantes para consultas futuras, integridade ou operações específicas. As políticas sobrepostas podem ser otimizadas depois de confirmar equivalência lógica e medir planos de consulta. Nenhum índice ou policy foi alterado.

### Encerramento e decisão

A auditoria documental e de leitura foi concluída. O deployment Preview está READY, o banco está saudável e os principais alertas foram registrados. **O projeto não está certificado como pronto para baseline executável ou para mudanças de segurança em produção**, porque oito fontes de migration seguem sem recuperação e os avisos de segurança precisam de revisão individual com testes funcionais.

Não foram executadas operações de escrita no Supabase. Não houve alterações em contas, perfis, plano Premium, assinaturas, pagamentos, catálogo, mídia, direitos, grants, policies, funções, triggers ou índices. Não houve cobrança Mercado Pago. Não houve merge, alteração de `main` ou deploy de produção.
