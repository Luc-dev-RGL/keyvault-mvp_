import type { ReactNode } from 'react';
import { Icon, type IconName } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';

export function EmptyState({
  icon = 'folder',
  title,
  description,
  action,
}: {
  icon?: IconName;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center px-5 py-12 text-center">
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--brand-soft)] bg-[var(--brand-tint)] text-[var(--brand-strong)]">
        <Icon name={icon} className="h-6 w-6" />
      </div>
      <h3 className="text-sm font-semibold text-[var(--text)]">{title}</h3>
      <p className="mt-1.5 max-w-md text-xs leading-5 text-[var(--text-2)]">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex flex-col items-center px-5 py-10 text-center" role="alert">
      <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--red-tint)] text-[var(--red-text)]">
        <Icon name="warning" className="h-5 w-5" />
      </div>
      <h3 className="text-sm font-semibold">Chargement impossible</h3>
      <p className="mt-1 max-w-lg text-xs leading-5 text-[var(--text-2)]">{message}</p>
      {onRetry && <Button variant="secondary" size="sm" className="mt-4" onClick={onRetry}><Icon name="refresh" className="h-4 w-4" />Réessayer</Button>}
    </div>
  );
}

export function LoadingState({ label = 'Chargement des données…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2.5 px-5 py-12 text-sm text-[var(--text-2)]" role="status">
      <Spinner size="sm" />
      {label}
    </div>
  );
}

export function ResourceState({
  loading,
  error,
  empty,
  onRetry,
  emptyContent,
  children,
}: {
  loading: boolean;
  error: string | null;
  empty: boolean;
  onRetry: () => void;
  emptyContent: ReactNode;
  children: ReactNode;
}) {
  if (loading) return <LoadingState />;
  if (error) return <ErrorState message={error} onRetry={onRetry} />;
  if (empty) return <>{emptyContent}</>;
  return <>{children}</>;
}

export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto">{children}</div>;
}

export function Table({ children, label }: { children: ReactNode; label: string }) {
  return (
    <table className="data-table" aria-label={label}>
      {children}
    </table>
  );
}
