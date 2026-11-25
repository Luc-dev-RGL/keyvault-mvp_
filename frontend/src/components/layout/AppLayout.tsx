import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { useTheme } from '@/hooks/use-theme';
import { Button } from '@/components/ui/button';

interface NavItem {
  to: string;
  label: string;
  end?: boolean;
}

const mainNav: NavItem[] = [
  { to: '/', label: 'Tableau de bord', end: true },
  { to: '/organisations', label: 'Organisations' },
  { to: '/projets', label: 'Projets' },
  { to: '/notifications', label: 'Notifications' },
];

const accountNav: NavItem[] = [
  { to: '/profil', label: 'Mon profil' },
  { to: '/securite', label: 'Sécurité' },
];

function navLinkClass(isActive: boolean): string {
  return [
    'block rounded-lg px-3 py-2 text-sm font-medium transition-colors',
    isActive
      ? 'bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200'
      : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800',
  ].join(' ');
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { theme, toggleTheme } = useTheme();
  const navigate = useNavigate();

  async function handleLogout() {
    try {
      await logout();
    } finally {
      navigate('/connexion', { replace: true });
    }
  }

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 dark:bg-slate-950">
      <header className="border-b border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-violet-600 font-mono text-sm font-bold text-white">
              KV
            </span>
            <span className="text-lg font-semibold tracking-tight">KeyVault</span>
          </Link>
          <div className="flex items-center gap-2">
            <span className="hidden text-sm text-slate-500 sm:block dark:text-slate-400">
              {user?.normalizedEmail}
            </span>
            <Button variant="ghost" size="sm" onClick={toggleTheme} aria-label="Changer de thème">
              {theme === 'dark' ? 'Thème clair' : 'Thème sombre'}
            </Button>
            <Button variant="secondary" size="sm" onClick={handleLogout}>
              Déconnexion
            </Button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-6 px-4 py-6">
        <aside className="hidden w-56 shrink-0 md:block">
          <nav className="space-y-1" aria-label="Navigation principale">
            {mainNav.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navLinkClass(isActive)}>
                {item.label}
              </NavLink>
            ))}
            <div className="pt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">
              Mon compte
            </div>
            {accountNav.map((item) => (
              <NavLink key={item.to} to={item.to} className={({ isActive }) => navLinkClass(isActive)}>
                {item.label}
              </NavLink>
            ))}
          </nav>
        </aside>

        <main className="min-w-0 flex-1">
          {/* Navigation mobile */}
          <nav className="mb-4 flex flex-wrap gap-2 md:hidden" aria-label="Navigation mobile">
            {[...mainNav, ...accountNav].map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-full px-3 py-1.5 text-xs font-medium ${
                    isActive
                      ? 'bg-violet-600 text-white'
                      : 'bg-white text-slate-600 border border-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:border-slate-800'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>
          <Outlet />
        </main>
      </div>

      <footer
        className="mt-auto border-t border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
        style={{ paddingBottom: 'max(1rem, env(safe-area-inset-bottom))' }}
      >
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-1 px-4 py-4 text-xs text-slate-500 sm:flex-row sm:items-center sm:justify-between dark:text-slate-400">
          <span>KeyVault — MVP collaboratif (Backend Node.js + Frontend React.js)</span>
          <span className="font-mono">Lots 1–2 livrés · Lots 3–8 à venir</span>
        </div>
      </footer>
    </div>
  );
}
