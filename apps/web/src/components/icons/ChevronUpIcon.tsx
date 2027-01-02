import { ChevronUp } from 'lucide-react'
import type { IconProps } from './types'

export function ChevronUpIcon({ size = 24, ...props }: IconProps) {
  return <ChevronUp size={size} aria-hidden="true" {...props} />
}
