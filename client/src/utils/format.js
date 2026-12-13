export function formatMoney(amount) {
  const value = Number(amount)
  const safeValue = Number.isFinite(value) ? value : 0
  return `PKR ${safeValue.toLocaleString('en-PK', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`
}

export function formatDate(isoDate) {
  if (!isoDate) return '—'
  const date = new Date(isoDate)
  if (Number.isNaN(date.getTime())) return '—'

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

export function getTrustLevel(score) {
  if (score >= 80) return 'Highly Trusted'
  if (score >= 60) return 'Trusted'
  if (score >= 40) return 'Caution'
  return 'Risky'
}
