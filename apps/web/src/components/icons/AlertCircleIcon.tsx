import { CircleAlert } from 'lucide-react'
import type { IconProps } from './types'

export function AlertCircleIcon({ size = 24, ...props }: IconProps) {
  return <CircleAlert size={size} aria-hidden="true" {...props} />
}
