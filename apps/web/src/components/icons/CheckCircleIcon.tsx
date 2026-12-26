import { CircleCheck } from 'lucide-react'
import type { IconProps } from './types'

export function CheckCircleIcon({ size = 24, ...props }: IconProps) {
  return <CircleCheck size={size} aria-hidden="true" {...props} />
}
