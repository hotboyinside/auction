import { useEffect, useState } from 'react'
import { millisecondsPerSecond } from '../../../constants/timing'
import { Button } from '../../ui/Button'
import { CodeForm, type CodeFormProps } from '../CodeForm'
import { challenge, now } from './fixtures'

const cooldownMs = Date.parse(challenge.resendAfter) - now
const lifetimeMs = Date.parse(challenge.expiresAt) - now

// Только для интерактивных историй. Статические состояния используют фиксированное время.
export function TimedCodeForm(props: CodeFormProps) {
  const [nowMs, setNowMs] = useState(props.nowMs)
  const [current, setCurrent] = useState(props.challenge)
  const initialTime = props.nowMs

  useEffect(() => {
    const startedAt = Date.now()
    const timer = setInterval(() => {
      setNowMs(initialTime + (Date.now() - startedAt))
    }, millisecondsPerSecond)

    return () => clearInterval(timer)
  }, [initialTime])

  function resend() {
    setCurrent({
      id: crypto.randomUUID(),
      expiresAt: new Date(nowMs + lifetimeMs).toISOString(),
      resendAfter: new Date(nowMs + cooldownMs).toISOString(),
    })
    props.onResend()
  }

  function skipWait() {
    setCurrent({ ...current, resendAfter: new Date(nowMs).toISOString() })
  }

  return (
    <>
      <CodeForm
        {...props}
        nowMs={nowMs}
        challenge={current}
        onResend={resend}
      />
      {nowMs < Date.parse(current.resendAfter) && (
        <Button variant="secondary" onClick={skipWait}>
          Пропустить ожидание
        </Button>
      )}
    </>
  )
}
