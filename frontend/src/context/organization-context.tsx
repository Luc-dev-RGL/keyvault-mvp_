import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { apiRequest } from '@/lib/api';
import type { Organization } from '@/lib/types';
import { useAuth } from '@/context/auth-context';

interface OrganizationContextValue {
  organizations: Organization[];
  organization: Organization | null;
  loading: boolean;
  error: string | null;
  selectOrganization: (id: string) => void;
  refreshOrganizations: () => Promise<void>;
}

const OrganizationContext = createContext<OrganizationContextValue | null>(null);

export function OrganizationProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [organizations, setOrganizations] = useState<Organization[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refreshOrganizations = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ organizations: Organization[] }>('/organizations');
      setOrganizations(data.organizations);
      setSelectedId((current) =>
        data.organizations.some((org) => org.id === current)
          ? current
          : (data.organizations[0]?.id ?? null),
      );
    } catch (err) {
      setOrganizations([]);
      setError(err instanceof Error ? err.message : 'Impossible de charger les organisations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOrganizations([]);
    setSelectedId(null);
    if (user) void refreshOrganizations();
    else setLoading(false);
  }, [user?.id, refreshOrganizations]);

  const organization = useMemo(
    () => organizations.find((org) => org.id === selectedId) ?? null,
    [organizations, selectedId],
  );

  const value = useMemo(
    () => ({
      organizations,
      organization,
      loading,
      error,
      selectOrganization: setSelectedId,
      refreshOrganizations,
    }),
    [organizations, organization, loading, error, refreshOrganizations],
  );

  return <OrganizationContext.Provider value={value}>{children}</OrganizationContext.Provider>;
}

export function useOrganizations(): OrganizationContextValue {
  const context = useContext(OrganizationContext);
  if (!context) throw new Error('useOrganizations doit être utilisé dans <OrganizationProvider>');
  return context;
}
