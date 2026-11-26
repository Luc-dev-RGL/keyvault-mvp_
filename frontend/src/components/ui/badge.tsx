import { type HTMLAttributes } from 'react';

type Variant = 'default' | 'planned' | 'success' | 'info' | 'warning' | 'danger' | 'purple';

const variantClasses: Record<Variant, string> = {
  default: 'bg-[var(--surface-3)] text-[var(--text-2)]',
  planned: 'bg-[var(--amber-tint)] text-[var(--amber-text)]',
  success: 'bg-[var(--green-tint)] text-[var(--green-text)]',
  info: 'bg-[var(--brand-tint)] text-[var(--brand-strong)]',
  warning: 'bg-[var(--amber-tint)] text-[var(--amber-text)]',
  danger: 'bg-[var(--red-tint)] text-[var(--red-text)]',
  purple: 'bg-[var(--brand-tint2)] text-[var(--brand-strong)]',
};

export function Badge({
  variant = 'default',
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLSpanElement> & { variant?: Variant }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-2 py-0.5 text-[10px] font-bold leading-4 ${variantClasses[variant]} ${className}`}
      {...props}
    >
      {children}
    </span>
  );
}
