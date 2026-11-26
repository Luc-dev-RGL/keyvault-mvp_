import { type LabelHTMLAttributes } from 'react';

export function Label({ className = '', ...props }: LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={`block text-xs font-semibold text-[var(--text-2)] ${className}`} {...props} />;
}

export function FieldError({ message }: { message: string | null }) {
  if (!message) return null;
  return <p className="text-[11px] font-medium text-[var(--red-text)]">{message}</p>;
}
