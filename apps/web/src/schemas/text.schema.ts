import { z } from 'zod'

export function requiredText(maxLength: number) {
  return z
    .string()
    .refine(
      (value) => Array.from(value).length <= maxLength,
      'До ' + maxLength + ' символов',
    )
    .trim()
    .min(1, 'Заполните поле')
    .refine(
      (value) => !value.includes('\0') && !/[\uD800-\uDFFF]/u.test(value),
      'Уберите некорректные символы',
    )
}
