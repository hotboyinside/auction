import { RefreshCw } from 'lucide-react'
import type { IconProps } from './types'

export function RefreshIcon({ size = 24, ...props }: IconProps) {
  return <RefreshCw size={size} aria-hidden="true" {...props} />
}
