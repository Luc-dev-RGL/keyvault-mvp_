import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useTheme } from '@/hooks/use-theme';
import { Icon } from '@/components/icons';

export function AuthShell({ children }: { children: ReactNode }) {
  const { theme, toggleTheme } = useTheme();
  return (
    <main className="auth-shell">
      <header className="absolute left-5 right-5 top-5 z-10 flex items-center justify-between sm:left-8 sm:right-8 sm:top-7">
        <Link to="/" className="auth-brand text-[var(--text)]" aria-label="KeyVault">
          <span className="logo-mark" aria-hidden="true"><i /><i /><i /><i /></span>
          <span><span className="block text-[19px] font-bold leading-5 tracking-[-.025em]">KeyVault</span><span className="block text-[9px] font-semibold uppercase tracking-[.13em] text-[var(--text-3)]">Espace sécurisé</span></span>
        </Link>
        <button type="button" className="icon-button border border-[var(--stroke)] bg-[var(--surface-solid)]" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre'}><Icon name={theme === 'dark' ? 'sun' : 'moon'} className="h-[18px] w-[18px]" /></button>
      </header>
      <div className="relative z-[1] w-full max-w-md pt-14">{children}</div>
      <footer className="absolute bottom-5 left-0 right-0 z-10 text-center text-[10px] text-[var(--text-3)]">PostgreSQL local · Chiffrement AES-256-GCM côté serveur</footer>
    </main>
  );
}
