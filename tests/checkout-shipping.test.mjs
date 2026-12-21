import { test } from 'node:test'
import assert from 'node:assert/strict'
import { shippingContext, needsShippingReview, checkoutTotal } from '../shared/utils/checkout-shipping.ts'

const options = [
  { provider: 'correios', serviceCode: '03298', serviceName: 'PAC', price: 18.5, deadlineText: '5 dias úteis' },
  { provider: 'correios', serviceCode: '03220', serviceName: 'SEDEX', price: 30, deadlineText: '2 dias úteis' },
]

test('requests a new delivery review only for API shipping validation errors', () => {
  const failure = errors => ({ data: { data: { errors } } })
  assert.equal(needsShippingReview(failure({ shipping_total: ['Confira o frete.'] })), true)
  assert.equal(needsShippingReview(failure({ 'customer.email': ['E-mail inválido'] })), false)
  assert.equal(needsShippingReview(new Error('Falha na conexão')), false)
})
test('changing CEP, product or quantity invalidates the shipping context', () => {
  const items = [{ product_id: 1, quantity: 2 }, { product_id: 2, quantity: 1 }]
  const initial = shippingContext('01001-000', items)
  assert.equal(initial, shippingContext('01001000', [...items].reverse()))
  assert.notEqual(initial, shippingContext('20000000', items))
  assert.notEqual(initial, shippingContext('01001000', [{ product_id: 1, quantity: 3 }]))
  assert.notEqual(initial, shippingContext('01001000', [{ product_id: 3, quantity: 2 }]))
})
test('order summary adds selected shipping to cart total with cent precision', () => {
  assert.equal(checkoutTotal(91, 18.5), 109.5)
  assert.equal(checkoutTotal(91, 0), 91)
  assert.equal(checkoutTotal(0.1, 0.2), 0.3)
})

test('reuses the preferred service with fresh prices for the full cart', async () => {
  const { preferredShippingOption } = await import('../shared/utils/checkout-shipping.ts')
  const destination = { zipcode: '01001000', provider: 'correios', serviceCode: '03220' }
  const cartOptions = options.map(option => ({ ...option, price: option.price + 10 }))
  assert.equal(preferredShippingOption(cartOptions, destination).price, 40)
  assert.equal(preferredShippingOption(cartOptions, destination).serviceCode, '03220')
  assert.equal(checkoutTotal(91, preferredShippingOption(cartOptions, destination).price), 131)
})
test('starts with cheapest available delivery and handles a removed preferred service', async () => {
  const { preferredShippingOption } = await import('../shared/utils/checkout-shipping.ts')
  assert.equal(preferredShippingOption([...options].reverse()).serviceCode, '03298')
  assert.equal(preferredShippingOption(options, { zipcode: '01001000', provider: 'correios', serviceCode: 'removed' }).serviceCode, '03298')
  assert.equal(preferredShippingOption([]), null)
  assert.equal(preferredShippingOption([{ ...options[0], price: 0 }, options[1]]).price, 0)
})
test('shipping destinations are isolated by store', async () => {
  const { shippingDestinationCookie } = await import('../shared/utils/checkout-shipping.ts')
  assert.notEqual(shippingDestinationCookie('loja-a'), shippingDestinationCookie('loja-b'))
  assert.equal(shippingDestinationCookie('loja-a'), shippingDestinationCookie('loja-a'))
})
