// ── Temporary ordering restriction ─────────────────────────────
//
// HOW TO REMOVE: delete this file, remove the import from
//   app/api/create-checkout-session/route.ts
//   app/api/send-order-email/route.ts
//   app/api/order-status/route.ts
// and revert the OrderForm UI changes (blockNotice state + notice block).
//
// HOW TO CHANGE THE DATE: update BLOCKED_DATE below (YYYY-MM-DD, Europe/Zagreb).
// Set it to '' to disable without deleting the file.
//
// The restriction is self-expiring: isOrderingBlocked() returns false
// on any date that does not exactly match BLOCKED_DATE.

const BLOCKED_DATE = '2026-07-26'

export const ORDER_BLOCK_NOTICE =
  'U nedjelju 26.7. ne vršimo dostavu. Naručivanje je ponovno dostupno od ponedjeljka 27.7.'

// ── Temporary delivery-date restrictions ──────────────────────
//
// Exact calendar dates only — not day-of-week logic.
// Delivery dates are YYYY-MM-DD strings from the date picker (Zagreb local calendar).
// After these dates pass, scheduling returns to normal with no further change.
//
// HOW TO REMOVE: delete this section and switch OrderForm back to unrestricted
// date/time handling (imports of getUnavailableDeliveryMessage, notices, and
// slot disabling). Server routes already call getUnavailableDeliveryMessage.

const BLOCKED_DELIVERY_DATES: Record<string, string> = {
  '2026-09-07':
    'Za ponedjeljak 7.9. ne primamo narudžbe. Dostava je ponovno moguća u utorak 8.9. od 16 h.',
  '2026-09-12':
    'Za subotu 12.9. ne primamo narudžbe. Dostava je ponovno moguća od ponedjeljka 14.9.',
  '2026-10-24':
    'Dostava za 24.10. nije dostupna. Molimo odaberite drugi datum. Hvala na razumijevanju! 🌸',
}

const LIMITED_DELIVERY_DATES: Record<string, { allowedSlot: string; notice: string }> = {
  '2026-09-08': {
    allowedSlot: '16-20',
    notice:      'U utorak 8.9. dostava je moguća od 16 do 20 h.',
  },
}

export function isDeliveryDateBlocked(date: string): boolean {
  return Boolean(BLOCKED_DELIVERY_DATES[date])
}

/** Informational notice for the selected delivery date, if restricted. */
export function getDeliveryRestrictionNotice(date: string): string | null {
  if (!date) return null
  if (BLOCKED_DELIVERY_DATES[date]) return BLOCKED_DELIVERY_DATES[date]
  if (LIMITED_DELIVERY_DATES[date]) return LIMITED_DELIVERY_DATES[date].notice
  return null
}

/** Returns a validation message if the chosen delivery date/time is unavailable. */
export function getUnavailableDeliveryMessage(
  deliveryDate: string,
  deliveryTime: string,
): string | null {
  if (!deliveryDate) return null
  if (BLOCKED_DELIVERY_DATES[deliveryDate]) {
    return BLOCKED_DELIVERY_DATES[deliveryDate]
  }
  const limited = LIMITED_DELIVERY_DATES[deliveryDate]
  if (limited && deliveryTime !== limited.allowedSlot) {
    return limited.notice
  }
  return null
}

/** True when this time-slot option must be hidden/disabled for the given date. */
export function isDeliveryTimeOptionDisabled(date: string, slot: string): boolean {
  return getUnavailableDeliveryMessage(date, slot) !== null
}

/** Clear a time that is invalid for the newly selected (still-orderable) date. */
export function coerceDeliveryTime(date: string, time: string): string {
  if (!date || isDeliveryDateBlocked(date)) return time
  if (getUnavailableDeliveryMessage(date, time)) return ''
  return time
}

// ── Christmas and New Year delivery closure, 2026/2027 ────────
//
// Exact calendar dates only. Days between the closures stay orderable,
// and each date becomes an ordinary past date once it has passed, so
// availability returns on its own. Europe/Zagreb is the calendar used
// for the customer notice below; delivery dates themselves are the
// YYYY-MM-DD values chosen in the date picker.

const HOLIDAY_BLOCKED_DELIVERY_DATES = [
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

/** Last Zagreb calendar day on which the holiday notice is shown. */
const HOLIDAY_NOTICE_THROUGH = '2027-01-06'

export const HOLIDAY_DELIVERY_NOTICE =
  'Obavijest: Dostava cvijeća neće biti dostupna od 24. do 27.12., od 31.12. do 3.1. te 6.1. Hvala na razumijevanju!'

function holidayDateLabel(iso: string): string {
  const [, month, day] = iso.split('-')
  return `${Number(day)}.${Number(month)}.`
}

for (const date of HOLIDAY_BLOCKED_DELIVERY_DATES) {
  BLOCKED_DELIVERY_DATES[date] =
    `Dostava za ${holidayDateLabel(date)} nije dostupna. Molimo odaberite drugi datum. Hvala na razumijevanju!`
}

/** Calendar date in Europe/Zagreb, as YYYY-MM-DD. */
export function zagrebCalendarDate(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('sv', {
    timeZone: 'Europe/Zagreb',
    year:     'numeric',
    month:    '2-digit',
    day:      '2-digit',
  }).format(now)
}

/**
 * Informational holiday notice near the delivery-date selector.
 * Hidden from 7 January 2027 (Europe/Zagreb) onward, with no further change.
 */
export function getHolidayDeliveryNotice(now: Date = new Date()): string | null {
  if (zagrebCalendarDate(now) > HOLIDAY_NOTICE_THROUGH) return null
  return HOLIDAY_DELIVERY_NOTICE
}

// Returns true only when the current wall-clock date in Europe/Zagreb
// matches BLOCKED_DATE exactly. Uses Intl (Node 18+, available on Vercel).
export function isOrderingBlocked(now: Date = new Date()): boolean {
  if (!BLOCKED_DATE) return false
  return zagrebCalendarDate(now) === BLOCKED_DATE
}
