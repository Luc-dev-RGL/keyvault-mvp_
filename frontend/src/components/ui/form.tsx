import { useId, type InputHTMLAttributes, type LabelHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { Icon } from '@/components/icons';
import { FieldError } from '@/components/ui/label';

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  required,
  children,
  className = '',
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string | null;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className}`}>
      <label htmlFor={htmlFor} className="block text-xs font-semibold text-[var(--text-2)]">
        {label}{required && <span className="ml-1 text-[var(--red-text)]" aria-hidden="true">*</span>}
      </label>
      {children}
      {hint && !error && <p className="text-[11px] leading-4 text-[var(--text-3)]">{hint}</p>}
      <FieldError message={error ?? null} />
    </div>
  );
}

export function Select({ className = '', children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <div className="select-wrap">
      <select className={`form-control ${className}`} {...props}>{children}</select>
      <Icon name="chevronDown" className="pointer-events-none absolute right-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-3)]" />
    </div>
  );
}

export function Textarea({ className = '', ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={`form-control min-h-24 resize-y py-2 ${className}`} {...props} />;
}

export function SearchInput({ className = '', ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <div className={`search-wrap ${className}`}>
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-3)]" />
      <input type="search" className="form-control pl-9" {...props} />
    </div>
  );
}

export function Checkbox({ label, description, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; description?: string }) {
  const id = useId();
  return (
    <label htmlFor={props.id ?? id} className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[var(--stroke)] bg-[var(--surface-2)] p-3">
      <input id={props.id ?? id} type="checkbox" className="mt-0.5 h-4 w-4 accent-[#0078d4]" {...props} />
      <span>
        <span className="block text-xs font-semibold">{label}</span>
        {description && <span className="mt-0.5 block text-[11px] leading-4 text-[var(--text-2)]">{description}</span>}
      </span>
    </label>
  );
}

export function Toggle({ label, description, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; description?: string }) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-4 py-1">
      <label htmlFor={props.id ?? id}>
        <span className="block text-xs font-semibold">{label}</span>
        {description && <span className="mt-0.5 block text-[11px] text-[var(--text-2)]">{description}</span>}
      </label>
      <input id={props.id ?? id} type="checkbox" className="toggle-input" {...props} />
    </div>
  );
}

export function InlineLabel({ className = '', ...props }: LabelHTMLAttributes<HTMLSpanElement>) {
  return <span className={`text-xs font-semibold text-[var(--text-2)] ${className}`} {...props} />;
}
