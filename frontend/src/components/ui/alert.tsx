import { type HTMLAttributes } from 'react';
import { Icon } from '@/components/icons';

type Variant = 'info' | 'success' | 'error' | 'warning';

const variantClasses: Record<Variant, string> = {
  info: 'border-[var(--brand-soft)] bg-[var(--brand-tint)] text-[var(--text)]',
  success: 'border-[#a9dfa5] bg-[var(--green-tint)] text-[var(--text)] dark:border-[#3f6e3e]',
  error: 'border-[var(--red-soft)] bg-[var(--red-tint)] text-[var(--text)]',
  warning: 'border-[#e5cf88] bg-[var(--amber-tint)] text-[var(--text)] dark:border-[#66572d]',
};

const iconClasses: Record<Variant, string> = {
  info: 'text-[var(--brand-strong)]',
  success: 'text-[var(--green-text)]',
  error: 'text-[var(--red-text)]',
  warning: 'text-[var(--amber-text)]',
};

const icons: Record<Variant, 'info' | 'checkCircle' | 'warning' | 'warning'> = {
  info: 'info', success: 'checkCircle', error: 'warning', warning: 'warning',
};

export function Alert({
  variant = 'info',
  className = '',
  children,
  ...props
}: HTMLAttributes<HTMLDivElement> & { variant?: Variant }) {
  return (
    <div
      role={variant === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-xs leading-5 ${variantClasses[variant]} ${className}`}
      {...props}
    >
      <Icon name={icons[variant]} className={`mt-0.5 h-4 w-4 shrink-0 ${iconClasses[variant]}`} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
