import { ChevronDown } from 'lucide-react'
import type { IconProps } from './types'

export function ChevronDownIcon({ size = 24, ...props }: IconProps) {
  return <ChevronDown size={size} aria-hidden="true" {...props} />
}
