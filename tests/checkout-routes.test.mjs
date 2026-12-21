import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { transpileModule, ModuleKind } from 'typescript'

// Exercise the real Nitro handlers with the SDK boundary replaced by a test client.
globalThis.defineEventHandler = handler => handler
globalThis.readBody = async event => event.body
globalThis.persistCartSession = event => { event.sessionPersisted = true }
globalThis.createServerElineaClient = event => event.client
globalThis.rethrowElineaError = error => { throw error }
globalThis.createError = details => Object.assign(new Error(details.message), details)

async function loadHandler(path) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8')
  const code = transpileModule(source, { compilerOptions: { module: ModuleKind.ESNext } }).outputText
    .replace("'../../shared/utils/checkout-payment'", JSON.stringify(new URL('../shared/utils/checkout-payment.ts', import.meta.url).href))
  return (await import(`data:text/javascript;base64,${Buffer.from(code).toString('base64')}`)).default
}
const quote = await loadHandler('../server/api/shipping/quote.post.ts')
const checkout = await loadHandler('../server/api/checkout.post.ts')
const option = { provider: 'correios', serviceCode: '03298', serviceName: 'PAC', price: 18.5, deadlineText: '5 dias úteis' }
function fixture() {
  const calls = []
  const event = { body: { customer: { name: 'Cliente', email: 'cliente@example.com' }, shippingAddress: { zipcode: '01001-000', street: 'Rua Teste', number: '1', city: 'São Paulo', state: 'SP', complement: 'Apto 2', district: 'Centro' }, shippingProvider: 'correios', shippingServiceCode: '03298', shippingTotal: 18.5 }, client: {
    payments: { methods: async () => [] },
    customer: { getProfile: async () => ({ id: 1 }) },
    cart: { get: async () => ({ items: [{ productId: 10, quantity: 2 }] }) },
    checkout: {
      calculateShipping: async input => { calls.push(['quote', input]); return [option] },
      createOrder: async input => { calls.push(['order', input]); return { id: 1, number: 'TEST-1', shippingTotal: input.shippingTotal, total: 109.5 } },
    },
  } }
  return { event, calls }
}
test('checkout sends the selection once and leaves freight and cart validation to the API', async () => {
  const { event, calls } = fixture()
  event.body.items = [{ productId: 999, quantity: 1 }]
  const response = await checkout(event)
  assert.equal(event.sessionPersisted, true)
  assert.deepEqual(calls.map(([name]) => name), ['order'])
  const input = calls[0][1]
  assert.equal(input.items, undefined)
  assert.equal(input.shippingTotal, 18.5)
  assert.equal(input.shippingProvider, 'correios')
  assert.equal(input.shippingServiceCode, '03298')
  assert.match(input.notes, /Apto 2/)
  assert.equal(response.data.total, 109.5)
})
test('checkout requires a delivery selection and a valid expected amount', async () => {
  for (const body of [{ shippingTotal: -1 }, { shippingTotal: null }, { shippingServiceCode: '' }]) {
    const { event, calls } = fixture()
    Object.assign(event.body, body)
    await assert.rejects(() => checkout(event), { statusCode: 422 })
    assert.equal(calls.length, 0)
  }
})
test('checkout forwards API rejections without retrying the order', async () => {
  for (const message of ['Carrinho vazio', 'Calcule o frete novamente', 'E-mail inválido']) {
    const { event } = fixture()
    let attempts = 0
    event.client.checkout.createOrder = async () => {
      attempts++
      throw Object.assign(new Error(message), { statusCode: 422 })
    }
    await assert.rejects(() => checkout(event), { statusCode: 422, message })
    assert.equal(attempts, 1)
  }
})
test('shipping quote supports current checkout cart and standalone product estimation', async () => {
  const { event, calls } = fixture()
  event.body = { provider: 'correios', zipcode: '01001-000' }
  await quote(event)
  assert.deepEqual(calls[0][1].items, [{ productId: 10, quantity: 2 }])
  event.body.items = [{ productId: 99, quantity: 1 }]
  await quote(event)
  assert.deepEqual(calls[1][1].items, [{ productId: 99, quantity: 1 }])
})
test('shipping quote rejects invalid CEP and quantities', async () => {
  const { event } = fixture()
  event.body = { provider: 'correios', zipcode: '123' }
  await assert.rejects(() => quote(event), { statusCode: 422 })
  event.body = { provider: 'correios', zipcode: '01001000', items: [{ productId: 1, quantity: 0 }] }
  await assert.rejects(() => quote(event), { statusCode: 422 })
})

test('checkout validates payment availability and login before creating the order', async () => {
  const { event, calls } = fixture()
  event.client.payments.methods = async () => [{ id: 7 }]
  await assert.rejects(() => checkout(event), { statusCode: 422 })
  assert.equal(calls.length, 0)
  event.body.paymentMethodId = 7
  event.body.customer.document = '52998224725'
  event.body.customer.phone = '11999999999'
  event.client.customer.getProfile = async () => { throw Object.assign(new Error('Entre na conta'), { statusCode: 401 }) }
  await assert.rejects(() => checkout(event), { statusCode: 401 })
  assert.equal(calls.length, 0)
})
