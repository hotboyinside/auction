import styles from './Money.module.scss'

const rubles = new Intl.NumberFormat('ru-RU')

type MoneyProps = { amountMinor: number | null; zeroLabel?: string }

function formatMoney(amountMinor: number, zeroLabel?: string) {
  if (amountMinor === 0 && zeroLabel) {
    return zeroLabel
  }

  if (!Number.isSafeInteger(amountMinor) || amountMinor < 0) {
    throw new RangeError('Expected a non-negative safe integer in kopecks')
  }

  // Сначала отделяем копейки, чтобы не потерять разряд на больших суммах.
  const fraction = amountMinor % 100
  const whole = rubles.format((amountMinor - fraction) / 100)
  const decimal = fraction === 0 ? '' : ',' + String(fraction).padStart(2, '0')

  return whole + decimal + '\u00a0₽'
}

export function Money({ amountMinor, zeroLabel }: MoneyProps) {
  const label =
    amountMinor === null ? 'Не указано' : formatMoney(amountMinor, zeroLabel)

  return <span className={styles.money}>{label}</span>
}
