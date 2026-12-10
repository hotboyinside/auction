export type MailContent = { subject: string; text: string; html: string }

export function otpMail(code: string): MailContent {
  if (!/^\d{6}$/.test(code)) {
    throw new TypeError('Invalid OTP')
  }

  return {
    subject: 'Код входа в «Аукционы»',
    text:
      'Ваш код входа: ' +
      code +
      '\nКод действует 10 минут с момента запроса.\nЕсли вы не запрашивали код, проигнорируйте это письмо.',
    html:
      '<p>Ваш код входа: <strong>' +
      code +
      '</strong></p><p>Код действует 10 минут с момента запроса.</p><p>Если вы не запрашивали код, проигнорируйте это письмо.</p>',
  }
}

export function notificationMail(
  template: 'reminder' | 'status',
  path: string,
  origin: URL,
): MailContent {
  const url = new URL(path, origin)

  if (
    !path.startsWith('/') ||
    url.origin !== origin.origin ||
    url.username ||
    url.password
  ) {
    throw new TypeError('Invalid notification link')
  }

  const subject =
    template === 'reminder'
      ? 'Напоминание об аукционе'
      : 'Обновление на площадке'

  const href = url.href
    .replaceAll('&', '&amp;')
    .replaceAll('"', '&quot;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')

  return {
    subject,
    text: subject + '\nОткрыть на площадке: ' + url.href,
    html:
      '<p>' +
      subject +
      '</p><p><a href="' +
      href +
      '">Открыть на площадке</a></p>',
  }
}
