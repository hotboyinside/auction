import { TriangleAlert } from 'lucide-react'
import type { IconProps } from './types'

export function AlertTriangleIcon({ size = 24, ...props }: IconProps) {
  return <TriangleAlert size={size} aria-hidden="true" {...props} />
}
