import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { parseArtificialOrderRequest } from '../lib/artificialOrderRequest'
import {
  HOLIDAY_DELIVERY_NOTICE,
  getHolidayDeliveryNotice,
  getUnavailableDeliveryMessage,
  isDeliveryDateBlocked,
  isDeliveryTimeOptionDisabled,
  isOrderingBlocked,
  zagrebCalendarDate,
} from '../lib/orderAvailability'
import { validateDeliveryDate, validateOrderDeliveryFields } from '../lib/orderFieldValidation'

function fail(message: string): never {
  console.error(`FAIL: ${message}`)
  process.exit(1)
}
function assert(condition: unknown, message: string) {
  if (!condition) fail(message)
}

const HOLIDAY_DATES = [
  '2026-12-24',
  '2026-12-25',
  '2026-12-26',
  '2026-12-27',
  '2026-12-31',
  '2027-01-01',
  '2027-01-02',
  '2027-01-03',
  '2027-01-06',
] as const

const OPEN_DATES = [
  '2026-12-23',
  '2026-12-28',
  '2026-12-29',
  '2026-12-30',
  '2027-01-04',
  '2027-01-05',
  '2027-01-07',
] as const

const SLOTS = ['', '08-12', '12-16', '16-20'] as const

const EARLIER_BLOCKS: Record<string, string> = {
  '2026-09-07': 'Za ponedjeljak 7.9. ne primamo narudžbe. Dostava je ponovno moguća u utorak 8.9. od 16 h.',
  '2026-09-12': 'Za subotu 12.9. ne primamo narudžbe. Dostava je ponovno moguća od ponedjeljka 14.9.',
  '2026-10-24': 'Dostava za 24.10. nije dostupna. Molimo odaberite drugi datum. Hvala na razumijevanju! 🌸',
}

function customer(deliveryDate: string, deliveryTime = '08-12') {
  return {
    fullName: 'Ana Horvat',
    phone: '+385 91 234 5678',
    email: 'ana@email.com',
    deliveryAddress: 'Ulica 1',
    deliveryCity: 'Rijeka',
    deliveryDate,
    deliveryTime,
  }
}

for (const date of HOLIDAY_DATES) {
  assert(isDeliveryDateBlocked(date), `${date} is blocked`)
  for (const slot of SLOTS) {
    const message = getUnavailableDeliveryMessage(date, slot)
    assert(message?.includes('nije dostupna'), `${date} ${slot || 'any time'} is rejected`)
    assert(isDeliveryTimeOptionDisabled(date, slot), `${date} ${slot || 'any time'} is disabled`)
  }
  assert(validateDeliveryDate(date).includes('nije dostupna'), `${date} fails delivery-date validation`)
  assert(validateOrderDeliveryFields(customer(date)) !== null, `${date} fails the server field check`)
  const parsed = parseArtificialOrderRequest({
    ...customer(date),
    sku: 'UM-007',
    paymentMethod: 'card',
  })
  assert(!parsed.ok, `Artificial order for ${date} is rejected before payment`)
  const noonZagreb = new Date(`${date}T11:00:00.000Z`)
  assert(zagrebCalendarDate(noonZagreb) === date, `${date} noon is that Zagreb calendar day`)
  assert(!isOrderingBlocked(noonZagreb), `Ordering stays open on ${date} for other delivery dates`)
}

for (const date of OPEN_DATES) {
  assert(!isDeliveryDateBlocked(date), `${date} stays available`)
  for (const slot of SLOTS) {
    assert(getUnavailableDeliveryMessage(date, slot) === null, `${date} ${slot || 'any time'} stays available`)
    assert(!isDeliveryTimeOptionDisabled(date, slot), `${date} ${slot || 'any time'} stays selectable`)
  }
  assert(validateDeliveryDate(date) === '', `${date} passes delivery-date validation`)
  assert(validateOrderDeliveryFields(customer(date, '')) === null, `${date} passes the server field check`)
  const parsed = parseArtificialOrderRequest({
    ...customer(date, '16-20'),
    sku: 'UM-007',
    paymentMethod: 'cash',
  })
  assert(parsed.ok, `Artificial order for ${date} is accepted`)
}

for (const [date, message] of Object.entries(EARLIER_BLOCKS)) {
  assert(getUnavailableDeliveryMessage(date, '08-12') === message, `${date} keeps its existing closure`)
}
assert(
  getUnavailableDeliveryMessage('2026-09-08', '16-20') === null,
  '8.9. still allows the 16–20 slot',
)
assert(
  getUnavailableDeliveryMessage('2026-09-08', '08-12') === 'U utorak 8.9. dostava je moguća od 16 do 20 h.',
  '8.9. still refuses morning delivery',
)

assert(
  isOrderingBlocked(new Date('2026-07-25T22:30:00.000Z')),
  '26.7. Zagreb still blocks ordering for that calendar day',
)
assert(
  !isOrderingBlocked(new Date('2026-07-26T22:30:00.000Z')),
  'Ordering block ends on the next Zagreb day',
)

assert(
  getHolidayDeliveryNotice(new Date('2026-12-17T12:00:00.000Z')) === HOLIDAY_DELIVERY_NOTICE,
  'Notice is shown before the closure',
)
assert(
  getHolidayDeliveryNotice(new Date('2027-01-06T22:30:00.000Z')) === HOLIDAY_DELIVERY_NOTICE,
  'Notice stays up through the evening of 6.1. in Zagreb',
)
assert(
  getHolidayDeliveryNotice(new Date('2027-01-06T23:30:00.000Z')) === null,
  'Notice hides once 7.1. starts in Zagreb',
)
assert(
  HOLIDAY_DELIVERY_NOTICE ===
    'Obavijest: Dostava cvijeća neće biti dostupna od 24. do 27.12., od 31.12. do 3.1. te 6.1. Hvala na razumijevanju!',
  'Notice text is the requested Croatian sentence',
)

const root = process.cwd()
function read(path: string) {
  return readFileSync(resolve(root, path), 'utf8')
}

for (const form of ['app/components/OrderForm.tsx', 'app/components/ArtificialOrderForm.tsx']) {
  const source = read(form)
  assert(source.includes('getHolidayDeliveryNotice'), `${form} shows the holiday notice`)
  assert(source.includes('getUnavailableDeliveryMessage'), `${form} rejects a blocked delivery date`)
  assert(source.includes('type="date"'), `${form} keeps a delivery date selector`)
}

const checkout = read('app/api/create-checkout-session/route.ts')
assert(
  checkout.indexOf('const slotError = getUnavailableDeliveryMessage') <
    checkout.indexOf('stripe.checkout.sessions.create'),
  'Card checkout rejects a blocked delivery date before Stripe',
)
const email = read('app/api/send-order-email/route.ts')
assert(
  email.indexOf('const slotError = getUnavailableDeliveryMessage') <
    email.indexOf('sendOrderNotificationEmail(order)'),
  'Cash orders reject a blocked delivery date before the order email',
)
const artificial = read('app/api/create-artificial-order/route.ts')
const artificialCheck = artificial.indexOf('const parsed = parseArtificialOrderRequest(body)')
assert(artificialCheck > -1, 'Artificial orders validate the delivery date')
assert(
  artificialCheck < artificial.indexOf('t.set(orderRef'),
  'Artificial cash orders are validated before they are saved',
)
assert(
  artificialCheck < artificial.indexOf('orderRef.set'),
  'Artificial card orders are validated before they are saved',
)
assert(
  artificialCheck < artificial.indexOf('stripe.checkout.sessions.create'),
  'Artificial card payment is refused before Stripe when the date is blocked',
)

console.log('PASS: holiday delivery availability')
