import { Button } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ReactNode } from 'react'

export function Btn({
  v = 'primary',
  disabled,
  icon,
  onClick,
  className,
  children,
}: {
  v?: 'primary' | 'outline' | 'ghost'
  disabled?: boolean
  icon?: ReactNode
  onClick?: () => void
  className?: string
  children?: ReactNode
}) {
  return (
    <Button variant={v} size="sm" disabled={disabled} icon={icon} onClick={onClick} className={className}>
      {children}
    </Button>
  )
}
