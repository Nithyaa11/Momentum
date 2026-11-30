import type { ReactNode } from 'react'

type Props = { title: string; subtitle?: string; action?: ReactNode }

/** Consistent page title block for every screen, with an optional action on the right. */
export function PageHeader({ title, subtitle, action }: Props) {
  return (
    <header className="mb-6 flex items-start justify-between gap-4">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {action}
    </header>
  )
}
