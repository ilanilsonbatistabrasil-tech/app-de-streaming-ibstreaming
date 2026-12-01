# Configuração do Mercado Pago — IBSTREAMING

Este documento prepara a configuração do checkout recorrente do plano IBSTREAMING Premium. Não coloque valores secretos neste arquivo, em commits, issues ou mensagens.

## 1. Variáveis do servidor

Cadastrar no ambiente de hospedagem do IBSTREAMING (somente ambiente de teste/homologação primeiro):

| Variável | Valor esperado | Segredo? |
|---|---|---|
| `MP_ACCESS_TOKEN` | Access Token de teste do Mercado Pago para a conta integradora | **Sim** |
| `MP_WEBHOOK_SECRET` | Chave secreta de assinatura dos Webhooks do Mercado Pago | **Sim** |
| `SUPABASE_SERVICE_ROLE_KEY` | Chave service_role do projeto Supabase correto | **Sim — altamente sensível** |
| `IBSTREAMING_APP_URL` | URL pública HTTPS do ambiente que está sendo testado, sem barra final | Não |

As variáveis `MP_ACCESS_TOKEN`, `MP_WEBHOOK_SECRET` e `SUPABASE_SERVICE_ROLE_KEY` são exclusivamente do servidor. Nunca usar prefixo `NEXT_PUBLIC_` nelas e nunca expô-las no navegador.

O projeto já possui configuração pública do Supabase em `lib/supabase/config.ts`; as variáveis públicas opcionais existentes são `NEXT_PUBLIC_IBSTREAMING_SUPABASE_URL` e `NEXT_PUBLIC_IBSTREAMING_SUPABASE_ANON_KEY`. Não substituir a URL/chave pública por credenciais administrativas.

## 2. Endereços do webhook e retorno

Com `IBSTREAMING_APP_URL` apontando para o domínio do ambiente de teste, a aplicação forma automaticamente:

- Webhook: `{IBSTREAMING_APP_URL}/api/billing/webhook`
- Retorno do checkout: `{IBSTREAMING_APP_URL}/?billing=return`

Cadastrar o endereço do webhook no painel do Mercado Pago e habilitar os eventos de assinatura recorrente (`subscription_preapproval`) e pagamento (`payment`). Copiar o segredo de assinatura gerado pelo painel para `MP_WEBHOOK_SECRET`.

## 3. Migrações necessárias no Supabase

Antes de qualquer checkout, revisar e aplicar na ordem indicada as duas migrações do branch:

1. `supabase/migrations/202612010001_mercadopago_billing_foundation.sql`
2. `supabase/migrations/202612010002_billing_one_open_subscription.sql`

A consulta de leitura feita em 01/12/2026 não encontrou essas duas versões na lista de migrações aplicadas. Portanto, considerar o banco ainda não preparado. Não iniciar testes de checkout antes de confirmar que ambas foram aplicadas no projeto correto.

## 4. Sequência segura de homologação

1. Confirmar que o ambiente de hospedagem é de teste e aponta para o projeto Supabase IBSTREAMING correto.
2. Cadastrar as quatro variáveis de servidor acima usando o cofre de variáveis da hospedagem; não enviá-las por chat ou commit.
3. Configurar o webhook no painel Mercado Pago com a URL de teste e copiar seu segredo.
4. Aplicar as migrações 001 e 002, nesta ordem, somente após revisão e autorização.
5. Confirmar no Supabase que as duas migrações aparecem como aplicadas e que as três tabelas de cobrança existem.
6. Fazer um checkout com credenciais de teste e validar o recebimento/assinatura do webhook.
7. Só depois de passar os testes, planejar a configuração de produção separadamente.

## 5. Limitações que precisam ser resolvidas antes da produção

O webhook atual ativa o plano após pagamento aprovado e assinatura autorizada, mas ainda não implementa de forma completa a reconciliação de reembolso, chargeback, inadimplência, cancelamento e expiração para revogar ou ajustar o acesso Premium. A experiência de retorno também ainda precisa consultar o estado real da assinatura em vez de tratar a volta do checkout como confirmação.

Por isso, esta integração deve ser considerada em preparação/homologação, não pronta para cobrança real em produção.
