import { forwardRef, type ButtonHTMLAttributes } from 'react';

type Variant = 'primary' | 'secondary' | 'danger' | 'ghost' | 'subtle';
type Size = 'xs' | 'sm' | 'md' | 'lg';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
}

const variantClasses: Record<Variant, string> = {
  primary:
    'border-transparent bg-[#0078d4] text-white shadow-sm hover:bg-[#106ebe] dark:bg-[#2b88d8] dark:text-white dark:hover:bg-[#3a96de]',
  secondary:
    'border border-[var(--stroke-strong)] bg-[var(--surface-solid)] text-[var(--text)] shadow-sm hover:border-[var(--text-3)] hover:bg-[var(--surface-2)]',
  danger: 'border-transparent bg-[#c42b1c] text-white shadow-sm hover:bg-[#a72617]',
  ghost: 'border-transparent text-[var(--text-2)] hover:bg-[var(--surface-3)] hover:text-[var(--text)]',
  subtle: 'border border-[var(--brand-soft)] bg-[var(--brand-tint)] text-[var(--brand-strong)] hover:bg-[var(--brand-tint2)]',
};

const sizeClasses: Record<Size, string> = {
  xs: 'min-h-7 px-2.5 py-1 text-[11px]',
  sm: 'min-h-8 px-3 py-1.5 text-xs',
  md: 'min-h-9 px-4 py-2 text-[13px]',
  lg: 'min-h-11 px-5 py-2.5 text-sm',
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = 'primary', size = 'md', className = '', type = 'button', ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${variantClasses[variant]} ${sizeClasses[size]} ${className}`}
      {...props}
    />
  );
});
