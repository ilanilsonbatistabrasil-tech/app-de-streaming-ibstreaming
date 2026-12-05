# Configuração do Mercado Pago — IBSTREAMING

Esta integração foi reconstruída para funcionar primeiro em **Vercel Preview**. O endpoint de checkout recusa explicitamente chamadas em Production.

## Variáveis no ambiente Preview

Cadastre somente em **Vercel → Project → Settings → Environment Variables**, selecionando **Preview**. Não altere as variáveis de Production.

| Variável | Conteúdo |
| --- | --- |
| `MP_ACCESS_TOKEN` | Access Token de teste da aplicação IBSTREAMING correta |
| `MP_WEBHOOK_SECRET` | Assinatura secreta da seção Webhooks dessa mesma aplicação |
| `MP_EXPECTED_APPLICATION_ID` | N.º da aplicação mostrado nas credenciais do aplicativo |
| `MP_EXPECTED_COLLECTOR_ID` | User ID da conta vendedora de teste |
| `MP_TEST_PAYER_EMAIL` | E-mail da conta compradora de teste do Mercado Pago |
| `IBSTREAMING_APP_URL` | URL HTTPS do alias Preview da branch |

A identidade da aplicação e a conta vendedora são conferidas antes do `POST /preapproval`. A resposta da criação e as consultas do webhook também são conferidas antes de qualquer liberação de acesso.

## Eventos de Webhooks necessários

Na aplicação Mercado Pago, configure a URL:

`https://<alias-preview>/api/billing/webhook`

Ative os eventos:

- `subscription_preapproval`
- `subscription_authorized_payment`
- `payment`

A assinatura HMAC é obrigatória. O endpoint consulta a assinatura, a fatura e o pagamento nas APIs do Mercado Pago; não confia apenas no corpo recebido pelo webhook.

## Regras de acesso

- Premium: R$ 37,99 por mês, 3 telas, 4K e sem anúncios.
- A autorização da assinatura, por si só, não libera Premium.
- O pagamento precisa estar com status `approved`, valor/moeda corretos e vinculado à assinatura e à conta IBSTREAMING.
- A role `admin` não é modificada pelo fluxo.
- Não há plano Free criado por esta integração.

## Segurança e operação

Nunca envie Access Token, chave pública, segredo de Webhook ou senha em conversas, issues ou logs. Mantenha credenciais somente nas variáveis de ambiente protegidas da Vercel.

Nenhuma migração do Supabase é aplicada por este documento. A estrutura existente das tabelas de cobrança foi conferida em modo somente leitura.

## Proteção SSO do Preview

O Preview do projeto exige autenticação SSO da Vercel. Não desative essa proteção. Antes de iniciar um checkout, habilite **Settings → Deployment Protection → Protection Bypass for Automation** e gere um segredo dedicado. A Vercel disponibiliza esse segredo no deployment como `VERCEL_AUTOMATION_BYPASS_SECRET`. O checkout acrescenta esse segredo somente à URL de notificação para que o Mercado Pago consiga entregar os Webhooks, sem tornar a aplicação Preview pública. Não copie o segredo para o código, para o chat ou para logs.
