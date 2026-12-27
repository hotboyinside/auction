import { Heart } from 'lucide-react'
import type { IconProps } from './types'

export function HeartIcon({ size = 24, ...props }: IconProps) {
  return <Heart size={size} aria-hidden="true" {...props} />
}
