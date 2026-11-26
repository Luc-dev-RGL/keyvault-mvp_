type Size = 'sm' | 'md' | 'lg';

const sizeClasses: Record<Size, string> = {
  sm: 'h-4 w-4 border-2',
  md: 'h-6 w-6 border-2',
  lg: 'h-10 w-10 border-[3px]',
};

export function Spinner({ size = 'md' }: { size?: Size }) {
  return (
    <span
      role="status"
      aria-label="Chargement"
      className={`inline-block animate-spin rounded-full border-[var(--stroke-strong)] border-t-[#0078d4] dark:border-t-[#4cc2ff] ${sizeClasses[size]}`}
    />
  );
}
