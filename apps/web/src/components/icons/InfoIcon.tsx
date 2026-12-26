import { Info } from 'lucide-react'
import type { IconProps } from './types'

export function InfoIcon({ size = 24, ...props }: IconProps) {
  return <Info size={size} aria-hidden="true" {...props} />
}
