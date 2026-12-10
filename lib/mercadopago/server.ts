import 'server-only'

import { createHmac, timingSafeEqual } from 'node:crypto'
import { IBSTREAMING_PREMIUM_PLAN } from '@/lib/billing/plan'

const MERCADO_PAGO_API = 'https://api.mercadopago.com'

export type MercadoPagoIdentity = {
  applicationId: string
  collectorId: string
}

export type MercadoPagoPreapproval = {
  id: string
  status: string
  init_point?: string
  sandbox_init_point?: string
  external_reference?: string
  next_payment_date?: string
  application_id?: number | string
  collector_id?: number | string
  payer_email?: string
  auto_recurring?: {
    transaction_amount?: number | string
    currency_id?: string
  }
}

export type MercadoPagoPayment = {
  id: number | string
  status: string
  transaction_amount: number | string
  currency_id: string
  date_approved?: string | null
  date_last_updated?: string | null
  preapproval_id?: string | null
  external_reference?: string | null
  application_id?: number | string
  collector_id?: number | string
}

export type MercadoPagoAuthorizedPayment = {
  id: number | string
  preapproval_id: string
  external_reference?: string | number
  currency_id: string
  transaction_amount: number | string
  status: string
  summarized?: string
  payment?: {
    id?: number | string
    status?: string
    status_detail?: string
  }
}

export type CreatePremiumPreapprovalInput = {
  payerEmail: string
  externalReference: string
  backUrl: string
  notificationUrl: string
  idempotencyKey: string
}

function getAccessToken(): string {
  const token = process.env.MP_ACCESS_TOKEN?.trim()
  if (!token) throw new Error('MP_ACCESS_TOKEN não está configurado.')
  return token
}

export function getExpectedMercadoPagoIdentity(): MercadoPagoIdentity {
  const applicationId = process.env.MP_EXPECTED_APPLICATION_ID?.trim()
  const collectorId = process.env.MP_EXPECTED_COLLECTOR_ID?.trim()

  if (!applicationId || !/^\d+$/.test(applicationId) ||
      !collectorId || !/^\d+$/.test(collectorId)) {
    throw new Error('Configure MP_EXPECTED_APPLICATION_ID e MP_EXPECTED_COLLECTOR_ID.')
  }

  // Nos tokens atuais da conta, o primeiro identificador numérico referencia a aplicação.
  // Bloqueia credenciais de outra aplicação antes de qualquer criação de assinatura.
  const tokenIdentity = getAccessToken().match(/^(?:APP_USR|TEST)-([0-9]+)-/)
  if (!tokenIdentity || tokenIdentity[1] !== applicationId) {
    throw new Error('O Access Token não corresponde à aplicação Mercado Pago configurada.')
  }

  return { applicationId, collectorId }
}

async function mercadoPagoRequest<T>(path: string, init: RequestInit): Promise<T> {
  const response = await fetch(`${MERCADO_PAGO_API}${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Authorization: `Bearer ${getAccessToken()}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...init.headers,
    },
  })

  const payload = await response.json().catch(() => null)
  if (!response.ok) {
    const message = payload && typeof payload.message === 'string'
      ? payload.message
      : `Mercado Pago respondeu HTTP ${response.status}.`
    throw new Error(message)
  }

  return payload as T
}

/** Confirma a conta vendedora do token antes de iniciar uma assinatura. */
export async function validateMercadoPagoCredentials(): Promise<MercadoPagoIdentity> {
  const expected = getExpectedMercadoPagoIdentity()
  const seller = await mercadoPagoRequest<{ id?: number | string }>('/users/me', { method: 'GET' })

  if (String(seller.id ?? '') !== expected.collectorId) {
    throw new Error('O Access Token pertence a uma conta vendedora diferente da configurada.')
  }

  return expected
}

export function assertMercadoPagoPreapprovalIdentity(
  preapproval: MercadoPagoPreapproval,
  expected: MercadoPagoIdentity,
): void {
  if (String(preapproval.application_id ?? '') !== expected.applicationId ||
      String(preapproval.collector_id ?? '') !== expected.collectorId) {
    throw new Error('A assinatura retornada pertence a outra aplicação ou conta vendedora.')
  }
}

/**
 * Cria uma assinatura mensal sem plano externo. O preço e a frequência vêm
 * exclusivamente da configuração do servidor.
 */
export async function createPremiumPreapproval(
  input: CreatePremiumPreapprovalInput,
): Promise<MercadoPagoPreapproval> {
  const body = {
    reason: IBSTREAMING_PREMIUM_PLAN.name,
    payer_email: input.payerEmail,
    external_reference: input.externalReference,
    back_url: input.backUrl,
    notification_url: input.notificationUrl,
    auto_recurring: {
      frequency: IBSTREAMING_PREMIUM_PLAN.interval,
      frequency_type: 'months',
      transaction_amount: IBSTREAMING_PREMIUM_PLAN.amount,
      currency_id: IBSTREAMING_PREMIUM_PLAN.currency,
    },
    status: 'pending',
  }

  return mercadoPagoRequest<MercadoPagoPreapproval>('/preapproval', {
    method: 'POST',
    headers: { 'X-Idempotency-Key': input.idempotencyKey },
    body: JSON.stringify(body),
  })
}

export async function getPreapproval(preapprovalId: string): Promise<MercadoPagoPreapproval> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(preapprovalId)) {
    throw new Error('Identificador de assinatura inválido.')
  }

  return mercadoPagoRequest<MercadoPagoPreapproval>(
    `/preapproval/${encodeURIComponent(preapprovalId)}`,
    { method: 'GET' },
  )
}

export async function getPayment(paymentId: string): Promise<MercadoPagoPayment> {
  if (!/^\d{1,30}$/.test(paymentId)) {
    throw new Error('Identificador de pagamento inválido.')
  }

  return mercadoPagoRequest<MercadoPagoPayment>(
    `/v1/payments/${encodeURIComponent(paymentId)}`,
    { method: 'GET' },
  )
}

export async function getAuthorizedPayment(
  authorizedPaymentId: string,
): Promise<MercadoPagoAuthorizedPayment> {
  if (!/^\d{1,30}$/.test(authorizedPaymentId)) {
    throw new Error('Identificador de fatura inválido.')
  }

  return mercadoPagoRequest<MercadoPagoAuthorizedPayment>(
    `/authorized_payments/${encodeURIComponent(authorizedPaymentId)}`,
    { method: 'GET' },
  )
}

/**
 * Valida a assinatura HMAC conforme o manifest oficial:
 * id:<data.id>;request-id:<x-request-id>;ts:<ts>;
 * Não impõe janela curta de tempo, pois o Mercado Pago reenvia notificações
 * quando não recebe confirmação; a idempotência é controlada no banco.
 */
export function verifyMercadoPagoWebhookSignature(input: {
  dataId: string | null
  requestId: string | null
  signatureHeader: string | null
}): boolean {
  const secret = process.env.MP_WEBHOOK_SECRET
  if (!secret || !input.dataId || !input.requestId || !input.signatureHeader) return false

  const fields = Object.fromEntries(
    input.signatureHeader.split(',').map((part) => {
      const separator = part.indexOf('=')
      if (separator < 0) return ['', '']
      return [part.slice(0, separator).trim(), part.slice(separator + 1).trim()]
    }),
  )

  const timestamp = fields.ts
  const receivedSignature = fields.v1
  if (!timestamp || !/^\d{10,16}$/.test(timestamp) ||
      !receivedSignature || !/^[a-fA-F0-9]{64}$/.test(receivedSignature)) {
    return false
  }

  const manifest = `id:${input.dataId.toLowerCase()};request-id:${input.requestId};ts:${timestamp};`
  const expected = createHmac('sha256', secret).update(manifest).digest()
  const received = Buffer.from(receivedSignature, 'hex')

  return received.length === expected.length && timingSafeEqual(received, expected)
}
