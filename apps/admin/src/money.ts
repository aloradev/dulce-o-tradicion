const units = new Intl.NumberFormat('es-MX')

export function formatMxn(amount: string) {
  const [whole, fraction] = amount.split('.')
  return '$ ' + units.format(BigInt(whole)) + '.' + fraction + ' MXN'
}
