import type { ReactNode } from 'react';
import { Icon } from '@/components/icons';

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  eyebrow?: string;
}) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        {eyebrow && (
          <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--brand-soft)] bg-[var(--brand-tint)] px-2.5 py-1 text-[10px] font-bold uppercase tracking-[.1em] text-[var(--brand-strong)]">
            <Icon name="shield" className="h-3 w-3" />
            {eyebrow}
          </div>
        )}
        <h1 className="text-[28px] font-bold leading-tight tracking-[-.025em] text-[var(--text)]">{title}</h1>
        {description && <p className="mt-2 max-w-3xl text-[13px] leading-5 text-[var(--text-2)]">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function SectionHeading({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--divider)] px-4 py-3.5 sm:px-5">
      <div>
        <h2 className="text-sm font-semibold text-[var(--text)]">{title}</h2>
        {description && <p className="mt-0.5 text-xs text-[var(--text-2)]">{description}</p>}
      </div>
      {action}
    </div>
  );
}
