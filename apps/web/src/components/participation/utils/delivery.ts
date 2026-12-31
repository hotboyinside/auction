const plural = new Intl.PluralRules('ru')

export function deliveryTime(days: number) {
  switch (plural.select(days)) {
    case 'one':
      return days + ' день'
    case 'few':
      return days + ' дня'
    default:
      return days + ' дней'
  }
}
