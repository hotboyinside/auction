import { ImageOff } from 'lucide-react'
import type { IconProps } from './types'

export function ImageOffIcon({ size = 24, ...props }: IconProps) {
  return <ImageOff size={size} aria-hidden="true" {...props} />
}
