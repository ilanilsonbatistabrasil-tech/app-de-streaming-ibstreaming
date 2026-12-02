import 'server-only'

import { createHmac, timingSafeEqual } from 'node:crypto'
import { IBSTREAMING_PREMIUM_PLAN } from '@/lib/billing/plan'

const MERCADO_PAGO_API = 'https://api.mercadopago.com'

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
    transaction_amount?: number
    currency_id?: string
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
  const token = process.env.MP_ACCESS_TOKEN
  if (!token) throw new Error('MP_ACCESS_TOKEN não está configurado.')
  return token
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
    const message =
      payload && typeof payload.message === 'string'
        ? payload.message
        : `Mercado Pago respondeu HTTP ${response.status}.`
    throw new Error(message)
  }

  return payload as T
}

/**
 * Cria uma assinatura mensal com preço definido exclusivamente no servidor.
 * O chamador deve autenticar o usuário, validar o e-mail e persistir a tentativa
 * de assinatura antes de disponibilizar o link de checkout.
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

export async function searchPreapprovalsByPayerEmail(payerEmail: string): Promise<{ results?: Array<{ id?: string; payer_id?: number | string; status?: string }> }> {
  const params = new URLSearchParams({ payer_email: payerEmail, limit: '100', offset: '0' })
  return mercadoPagoRequest(`/preapproval/search?${params.toString()}`, { method: 'GET' })
}

export async function getPreapproval(
  preapprovalId: string,
): Promise<MercadoPagoPreapproval> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(preapprovalId)) {
    throw new Error('Identificador de assinatura inválido.')
  }

  return mercadoPagoRequest<MercadoPagoPreapproval>(
    `/preapproval/${encodeURIComponent(preapprovalId)}`,
    { method: 'GET' },
  )
}

/**
 * Valida a assinatura HMAC SHA-256 do webhook do Mercado Pago.
 * O segredo é lido apenas no servidor. A ausência de cabeçalhos ou segredo
 * resulta em rejeição, nunca em aceitação permissiva.
 */
export function verifyMercadoPagoWebhookSignature(input: {
  dataId: string | null
  requestId: string | null
  signatureHeader: string | null
}): boolean {
  const secret = process.env.MP_WEBHOOK_SECRET
  if (!secret || !input.dataId || !input.requestId || !input.signatureHeader) {
    return false
  }

  const fields = Object.fromEntries(
    input.signatureHeader.split(',').map((part) => {
      const separator = part.indexOf('=')
      if (separator < 0) return ['', '']
      return [
        part.slice(0, separator).trim(),
        part.slice(separator + 1).trim(),
      ]
    }),
  )

  const timestamp = fields.ts
  const receivedSignature = fields.v1
  if (!timestamp || !/^[0-9]{10,16}$/.test(timestamp) || !receivedSignature || !/^[a-fA-F0-9]{64}$/.test(receivedSignature)) {
    return false
  }

  // Os Webhooks do Mercado Pago podem apresentar ts em segundos ou milissegundos,
  // conforme o produto integrado. Normalize para milissegundos e limite replay.
  const parsedTimestamp = Number(timestamp)
  const timestampMs = timestamp.length <= 10 ? parsedTimestamp * 1000 : parsedTimestamp
  if (!Number.isSafeInteger(timestampMs) || Math.abs(Date.now() - timestampMs) > 5 * 60 * 1000) {
    return false
  }

  const normalizedId = input.dataId.toLowerCase()
  const manifest = `id:${normalizedId};request-id:${input.requestId};ts:${timestamp};`
  const expected = createHmac('sha256', secret).update(manifest).digest()
  const received = Buffer.from(receivedSignature, 'hex')

  return received.length === expected.length && timingSafeEqual(received, expected)
}

export type MercadoPagoPayment = {
  id: number | string
  status: string
  transaction_amount: number
  currency_id: string
  date_approved?: string | null
  preapproval_id?: string | null
}

export async function getPayment(paymentId: string): Promise<MercadoPagoPayment> {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(paymentId)) {
    throw new Error('Identificador de pagamento inválido.')
  }

  return mercadoPagoRequest<MercadoPagoPayment>(
    `/v1/payments/${encodeURIComponent(paymentId)}`,
    { method: 'GET' },
  )
}
