import type { CheckoutInput, PaymentMethod } from '@elinea/sdk'
import { isValidCpf } from '../../shared/utils/checkout-payment'

export default defineEventHandler(async (event) => {
  const body = await readBody<CheckoutInput & { paymentMethodId?: number }>(event)
  if (!body?.customer || !body.shippingAddress || typeof body.shippingAddress.zipcode !== 'string' ||
      !/^\d{8}$/.test(body.shippingAddress.zipcode.replace(/\D/g, '')) ||
      typeof body.shippingProvider !== 'string' || typeof body.shippingServiceCode !== 'string' || !body.shippingServiceCode.trim() ||
      !Number.isFinite(body.shippingTotal) || body.shippingTotal < 0) {
    throw createError({ statusCode: 422, message: 'Informe os dados do pedido e selecione uma entrega.' })
  }
  persistCartSession(event)
  try {
    const client = createServerElineaClient(event)
    const paymentMethods: PaymentMethod[] = await client.payments.methods()
    if (paymentMethods.length) {
      if (!paymentMethods.some(method => method.id === body.paymentMethodId)) throw createError({ statusCode: 422, message: 'Selecione uma opção de pagamento disponível.' })
      if (!isValidCpf(body.customer.document || '') || !/^\d{10,11}$/.test((body.customer.phone || '').replace(/\D/g, ''))) {
        throw createError({ statusCode: 422, message: 'Informe CPF válido e telefone com DDD para o pagamento.' })
      }
      await client.customer.getProfile()
    }
    return { data: await client.checkout.createOrder({
      customer: body.customer,
      shippingAddress: body.shippingAddress,
      shippingProvider: body.shippingProvider,
      shippingServiceCode: body.shippingServiceCode,
      shippingTotal: body.shippingTotal,
      notes: [
        body.shippingAddress.district ? `Bairro: ${body.shippingAddress.district}` : '',
        body.shippingAddress.complement ? `Complemento: ${body.shippingAddress.complement}` : '',
      ].filter(Boolean).join('\n'),
    }) }
  } catch (error) {
    rethrowElineaError(error)
  }
})
