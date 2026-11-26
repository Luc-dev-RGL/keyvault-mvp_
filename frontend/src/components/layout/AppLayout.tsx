import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/context/auth-context';
import { useOrganizations } from '@/context/organization-context';
import { useToast } from '@/context/toast-context';
import { useTheme } from '@/hooks/use-theme';
import { useResource } from '@/hooks/use-resource';
import { apiRequest } from '@/lib/api';
import { errorMessage, formatShortDate, initials, notificationLabels } from '@/lib/format';
import type { Notification, Project } from '@/lib/types';
import { Badge } from '@/components/ui/badge';
import { Modal } from '@/components/ui/overlay';
import { EmptyState, ErrorState, LoadingState } from '@/components/ui/states';
import { Icon, type IconName } from '@/components/icons';
import { CreateOrganizationModal } from '@/components/create-entity-modals';

const mainNav: { to: string; label: string; icon: IconName; end?: boolean }[] = [
  { to: '/', label: 'Tableau de bord', icon: 'home', end: true },
  { to: '/organisations', label: 'Organisations', icon: 'building' },
  { to: '/projets', label: 'Projets', icon: 'folder' },
  { to: '/notifications', label: 'Notifications', icon: 'bell' },
];

const accountNav: { to: string; label: string; icon: IconName }[] = [
  { to: '/profil', label: 'Mon profil', icon: 'user' },
  { to: '/securite', label: 'Sécurité', icon: 'lock' },
];

function navLinkClass(isActive: boolean): string {
  return `nav-item${isActive ? ' active' : ''}`;
}

function currentSection(pathname: string): string {
  if (pathname === '/') return 'Tableau de bord';
  if (pathname.startsWith('/organisations')) return 'Organisations';
  if (pathname.startsWith('/projets')) {
    if (pathname.includes('/coffre/')) return 'Projets / Coffre';
    if (pathname.includes('/acces')) return 'Projets / Accès temporaires';
    if (pathname.includes('/activite')) return 'Projets / Activité';
    if (pathname.includes('/membres')) return 'Projets / Membres';
    if (pathname.includes('/parametres')) return 'Projets / Paramètres';
    return 'Projets';
  }
  if (pathname.startsWith('/notifications')) return 'Notifications';
  if (pathname.startsWith('/profil')) return 'Mon profil';
  if (pathname.startsWith('/securite')) return 'Sécurité';
  return 'KeyVault';
}

function Logo() {
  return (
    <Link to="/" className="flex items-center gap-2.5 text-[var(--text)]" aria-label="KeyVault — Tableau de bord">
      <span className="logo-mark" aria-hidden="true"><i /><i /><i /><i /></span>
      <span className="min-w-0">
        <span className="block text-[17px] font-bold leading-4 tracking-[-.02em]">KeyVault</span>
        <span className="mt-1 block text-[8.5px] font-bold uppercase tracking-[.15em] text-[var(--text-3)]">Espace sécurisé</span>
      </span>
    </Link>
  );
}

function GlobalSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiRequest<{ projects: Project[] }>('/projects')
      .then((data) => { if (!cancelled) setProjects(data.projects); })
      .catch((err) => { if (!cancelled) setError(errorMessage(err)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [open]);

  const results = useMemo(() => {
    const normalized = query.trim().toLocaleLowerCase('fr');
    return projects.filter((project) =>
      !project.archivedAt && (!normalized || `${project.name} ${project.description ?? ''} ${project.slug}`.toLocaleLowerCase('fr').includes(normalized)),
    ).slice(0, 8);
  }, [projects, query]);

  function go(project: Project) {
    onClose();
    navigate(`/projets/${project.id}`);
  }

  return (
    <Modal open={open} onClose={onClose} title="Rechercher un projet" description="Parcourez les projets accessibles et ouvrez leurs sections autorisées." size="lg">
      <div className="relative">
        <Icon name="search" className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-3)]" />
        <input
          data-autofocus
          className="form-control h-11 pl-10 text-sm"
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Nom, description ou slug…"
          aria-label="Recherche de projets"
          onKeyDown={(event) => {
            if (event.key === 'Enter' && results[0]) go(results[0]);
          }}
        />
      </div>
      <div className="mt-3 overflow-hidden rounded-lg border border-[var(--stroke)]">
        {loading ? <LoadingState label="Recherche…" /> : error ? <ErrorState message={error} /> : results.length === 0 ? (
          <EmptyState icon="search" title="Aucun projet trouvé" description="Essayez un autre terme ou créez un nouveau projet." />
        ) : (
          <ul className="divide-y divide-[var(--divider)]">
            {results.map((project) => (
              <li key={project.id}>
                <button type="button" className="flex w-full items-center gap-3 px-3.5 py-3 text-left hover:bg-[var(--brand-tint)]" onClick={() => go(project)}>
                  <span className="flex h-9 w-9 flex-none items-center justify-center rounded-lg bg-[var(--brand-tint)] text-[var(--brand-strong)]"><Icon name="folder" className="h-4 w-4" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{project.name}</span>
                    <span className="block truncate text-[11px] text-[var(--text-2)]">{project.description || project.slug}</span>
                  </span>
                  <span className="hidden text-[10px] text-[var(--text-3)] sm:block">{project.secretCount} secret{project.secretCount > 1 ? 's' : ''}</span>
                  <Icon name="chevronRight" className="h-4 w-4 text-[var(--text-3)]" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Modal>
  );
}

function NotificationPanel({ onClose }: { onClose: () => void }) {
  const { data, error, loading, refresh } = useResource(() => apiRequest<{ notifications: Notification[]; unreadCount: number }>('/me/notifications'));
  const { toast } = useToast();
  const navigate = useNavigate();
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => void refresh(), 60000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  async function markRead(id: string) {
    setBusyId(id);
    try {
      await apiRequest(`/me/notifications/${id}/read`, { method: 'POST' });
      await refresh();
    } catch (err) {
      toast(errorMessage(err), 'error');
    } finally {
      setBusyId(null);
    }
  }

  async function markAll() {
    try {
      await apiRequest('/me/notifications/read-all', { method: 'POST' });
      await refresh();
      toast('Notifications marquées comme lues.');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  }

  return (
    <div className="absolute right-0 top-[calc(100%+10px)] z-50 w-[min(360px,calc(100vw-24px))] overflow-hidden rounded-xl border border-[var(--stroke)] bg-[var(--surface-solid)] shadow-2xl" role="region" aria-label="Notifications récentes">
      <div className="flex items-center justify-between border-b border-[var(--divider)] px-4 py-3">
        <div className="flex items-center gap-2"><h2 className="text-sm font-semibold">Notifications</h2>{!!data?.unreadCount && <Badge variant="info">{data.unreadCount}</Badge>}</div>
        <button type="button" className="text-[11px] font-semibold text-[var(--brand-strong)] hover:underline disabled:opacity-50" onClick={() => void markAll()} disabled={!data?.unreadCount}>Tout marquer comme lu</button>
      </div>
      {loading && !data ? <LoadingState label="Chargement…" /> : error ? <ErrorState message={error} onRetry={() => void refresh()} /> : !data?.notifications.length ? (
        <EmptyState icon="bell" title="Aucune notification" description="Les invitations et décisions d’accès apparaîtront ici." />
      ) : (
        <ul className="max-h-[360px] divide-y divide-[var(--divider)] overflow-y-auto">
          {data.notifications.slice(0, 5).map((notification) => (
            <li key={notification.id} className={`flex gap-2.5 px-4 py-3 ${!notification.readAt ? 'bg-[var(--brand-tint)]' : ''}`}>
              <span className="mt-0.5 flex h-7 w-7 flex-none items-center justify-center rounded-md bg-[var(--surface-3)] text-[var(--text-2)]"><Icon name="bell" className="h-3.5 w-3.5" /></span>
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold">{notificationLabels[notification.type] ?? 'Nouvelle notification'}</p>
                <p className="mt-0.5 truncate text-[11px] text-[var(--text-2)]">{notification.organizationName}</p>
                <p className="mt-0.5 text-[10px] text-[var(--text-3)]">{formatShortDate(notification.createdAt)}</p>
              </div>
              {!notification.readAt && <button type="button" className="icon-button h-7 w-7" disabled={busyId === notification.id} onClick={() => void markRead(notification.id)} aria-label="Marquer comme lu"><Icon name="check" className="h-3.5 w-3.5" /></button>}
            </li>
          ))}
        </ul>
      )}
      <button type="button" className="flex w-full items-center justify-center gap-1.5 border-t border-[var(--divider)] py-2.5 text-xs font-semibold text-[var(--brand-strong)] hover:bg-[var(--brand-tint)]" onClick={() => { onClose(); navigate('/notifications'); }}>
        Voir toutes les notifications <Icon name="arrowRight" className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const { organizations, organization, loading: orgLoading, error: orgError, selectOrganization, refreshOrganizations } = useOrganizations();
  const { theme, toggleTheme } = useTheme();
  const { toast } = useToast();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [createOrgOpen, setCreateOrgOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [notificationOpen, setNotificationOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const notifications = useResource(() => apiRequest<{ notifications: Notification[]; unreadCount: number }>('/me/notifications'));

  useEffect(() => {
    setSidebarOpen(false);
    setProfileOpen(false);
    setNotificationOpen(false);
    setSearchOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const timer = window.setInterval(() => void notifications.refresh(), 60000);
    return () => window.clearInterval(timer);
  }, [notifications.refresh]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLocaleLowerCase() === 'k') {
        event.preventDefault();
        setSearchOpen((open) => !open);
      }
      if (event.key === 'Escape') {
        setNotificationOpen(false);
        setProfileOpen(false);
        setSidebarOpen(false);
      }
    }
    function onPointerDown(event: PointerEvent) {
      if (headerRef.current && !headerRef.current.contains(event.target as Node)) {
        setNotificationOpen(false);
        setProfileOpen(false);
      }
    }
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, []);

  useEffect(() => {
    document.title = `${currentSection(location.pathname)} · KeyVault`;
  }, [location.pathname]);

  async function handleLogout() {
    try {
      await logout();
    } catch (err) {
      toast(errorMessage(err), 'error');
      return;
    }
    navigate('/connexion', { replace: true });
  }

  function renderNav(items: typeof mainNav) {
    return items.map((item) => (
      <NavLink key={item.to} to={item.to} end={item.end} className={({ isActive }) => navLinkClass(isActive)}>
        <Icon name={item.icon} className="h-[17px] w-[17px]" />
        <span className="flex-1">{item.label}</span>
        {item.to === '/notifications' && !!notifications.data?.unreadCount && <Badge variant="info">{notifications.data.unreadCount}</Badge>}
      </NavLink>
    ));
  }

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      {sidebarOpen && <button type="button" className="fixed inset-0 z-50 bg-[var(--scrim)] lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Fermer la navigation" />}
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`} aria-label="Navigation principale">
        <div className="flex items-center justify-between px-4 pb-3 pt-4">
          <Logo />
          <button type="button" className="icon-button lg:hidden" onClick={() => setSidebarOpen(false)} aria-label="Fermer le menu"><Icon name="close" className="h-4 w-4" /></button>
        </div>
        <div className="px-3 pb-3">
          <div className="rounded-lg border border-[var(--stroke)] bg-[var(--surface-solid)] p-2 shadow-sm">
            <div className="mb-1.5 flex items-center justify-between px-1">
              <span className="text-[9px] font-bold uppercase tracking-[.1em] text-[var(--text-3)]">Organisation</span>
              <button type="button" className="icon-button h-6 w-6" onClick={() => setCreateOrgOpen(true)} aria-label="Créer une organisation" title="Créer une organisation"><Icon name="plus" className="h-3.5 w-3.5" /></button>
            </div>
            {orgLoading ? (
              <p className="px-1 py-1 text-xs text-[var(--text-3)]">Chargement…</p>
            ) : organizations.length > 0 ? (
              <div className="relative">
                <Icon name="building" className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--brand-strong)]" />
                <select className="form-control min-h-9 pl-8 pr-7 text-xs font-semibold" value={organization?.id ?? ''} onChange={(event) => selectOrganization(event.target.value)} aria-label="Organisation active">
                  {organizations.map((org) => <option value={org.id} key={org.id}>{org.name}</option>)}
                </select>
                <Icon name="chevronDown" className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-3)]" />
              </div>
            ) : (
              <button type="button" className="w-full rounded-md px-1 py-1 text-left text-xs text-[var(--brand-strong)] hover:underline" onClick={() => setCreateOrgOpen(true)}>{orgError ? 'Réessayer la création' : 'Créer votre organisation'}</button>
            )}
            {organization && <p className="mt-1.5 px-1 text-[10px] text-[var(--text-3)]">{organization.projectCount} projet{organization.projectCount > 1 ? 's' : ''} · {organization.memberCount} membre{organization.memberCount > 1 ? 's' : ''}</p>}
          </div>
        </div>
        <nav className="sidebar-nav">
          <div className="nav-section">Espace de travail</div>
          {renderNav(mainNav)}
          <div className="nav-section">Compte</div>
          {renderNav(accountNav)}
        </nav>
        <div className="border-t border-[var(--divider)] px-4 py-3">
          <div className="flex items-center gap-2 text-[10px] text-[var(--text-3)]"><Icon name="shield" className="h-3.5 w-3.5 text-[var(--green-text)]" /><span>Secrets chiffrés côté serveur</span></div>
        </div>
      </aside>

      <div className="app-main">
        <header className="topbar" ref={headerRef}>
          <button type="button" className="icon-button lg:hidden" onClick={() => setSidebarOpen(true)} aria-label="Ouvrir le menu" aria-expanded={sidebarOpen}><Icon name="menu" className="h-5 w-5" /></button>
          <div className="mr-2 hidden min-w-0 items-center gap-2 text-xs sm:flex">
            <span className="text-[var(--text-3)]">KeyVault</span><Icon name="chevronRight" className="h-3 w-3 text-[var(--text-3)]" /><span className="truncate font-semibold">{currentSection(location.pathname)}</span>
          </div>
          <button type="button" className="topbar-search ml-auto flex min-w-[220px] items-center gap-2 rounded-md border border-[var(--stroke)] bg-[var(--surface-solid)] px-2.5 py-1.5 text-left text-xs text-[var(--text-3)] hover:border-[var(--brand-soft)]" onClick={() => setSearchOpen(true)} aria-label="Rechercher un projet (Ctrl K)">
            <Icon name="search" className="h-4 w-4" /><span className="flex-1 truncate">Rechercher un projet…</span><kbd className="hidden rounded border border-[var(--stroke)] bg-[var(--surface-2)] px-1.5 py-0.5 font-mono text-[9px] md:block">Ctrl K</kbd>
          </button>
          <button type="button" className="icon-button" onClick={toggleTheme} aria-label={theme === 'dark' ? 'Activer le thème clair' : 'Activer le thème sombre'} title={theme === 'dark' ? 'Thème clair' : 'Thème sombre'}><Icon name={theme === 'dark' ? 'sun' : 'moon'} className="h-[18px] w-[18px]" /></button>
          <div className="relative">
            <button type="button" className="icon-button relative" onClick={() => { setNotificationOpen((open) => !open); setProfileOpen(false); }} aria-label={`Notifications${notifications.data?.unreadCount ? `, ${notifications.data.unreadCount} non lues` : ''}`} aria-expanded={notificationOpen}>
              <Icon name="bell" className="h-[18px] w-[18px]" />
              {!!notifications.data?.unreadCount && <span className="absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full border-2 border-[var(--surface-solid)] bg-[#d13438] px-0.5 text-[8px] font-bold leading-none text-white">{notifications.data.unreadCount > 99 ? '99+' : notifications.data.unreadCount}</span>}
            </button>
            {notificationOpen && <NotificationPanel onClose={() => setNotificationOpen(false)} />}
          </div>
          <div className="mx-1 hidden h-6 w-px bg-[var(--stroke)] sm:block" />
          <div className="relative">
            <button type="button" className="flex items-center gap-2 rounded-md p-1 hover:bg-[var(--surface-3)]" onClick={() => { setProfileOpen((open) => !open); setNotificationOpen(false); }} aria-expanded={profileOpen} aria-label="Menu du profil">
              <span className="avatar">{initials(user?.name ?? '')}</span>
              <span className="hidden max-w-32 text-left xl:block"><span className="block truncate text-xs font-semibold leading-4">{user?.name}</span><span className="block truncate text-[10px] leading-4 text-[var(--text-3)]">{user?.normalizedEmail}</span></span>
              <Icon name="chevronDown" className="hidden h-3 w-3 text-[var(--text-3)] sm:block" />
            </button>
            {profileOpen && (
              <div className="absolute right-0 top-[calc(100%+8px)] z-50 w-56 rounded-lg border border-[var(--stroke)] bg-[var(--surface-solid)] p-1.5 shadow-2xl" role="menu" aria-label="Compte">
                <div className="border-b border-[var(--divider)] px-2.5 py-2"><p className="truncate text-xs font-semibold">{user?.name}</p><p className="truncate text-[10px] text-[var(--text-3)]">{user?.normalizedEmail}</p></div>
                {accountNav.map((item) => <Link key={item.to} role="menuitem" to={item.to} className="nav-item !my-0"><Icon name={item.icon} className="h-4 w-4" />{item.label}</Link>)}
                <div className="my-1 border-t border-[var(--divider)]" />
                <button type="button" role="menuitem" className="nav-item !my-0 text-[var(--red-text)]" onClick={() => void handleLogout()}><Icon name="logout" className="h-4 w-4" />Déconnexion</button>
              </div>
            )}
          </div>
        </header>
        <main id="contenu" className="content-wrap page-enter" tabIndex={-1}><Outlet /></main>
      </div>
      <GlobalSearch open={searchOpen} onClose={() => setSearchOpen(false)} />
      <CreateOrganizationModal open={createOrgOpen} onClose={() => setCreateOrgOpen(false)} onCreated={() => void refreshOrganizations()} />
    </div>
  );
}
