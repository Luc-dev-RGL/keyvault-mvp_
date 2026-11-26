import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/auth-context';
import { OrganizationProvider } from '@/context/organization-context';
import { ToastProvider } from '@/context/toast-context';
import { ProtectedRoute } from '@/components/ProtectedRoute';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoginPage } from '@/pages/auth/LoginPage';
import { RegisterPage } from '@/pages/auth/RegisterPage';
import { ForgotPasswordPage } from '@/pages/auth/ForgotPasswordPage';
import { ResetPasswordPage } from '@/pages/auth/ResetPasswordPage';
import { AcceptInvitationPage } from '@/pages/auth/AcceptInvitationPage';
import { DashboardPage } from '@/pages/DashboardPage';
import { ListOrganizationsPage } from '@/pages/organizations/ListOrganizationsPage';
import { OrganizationDetailPage } from '@/pages/organizations/OrganizationDetailPage';
import { ListProjectsPage } from '@/pages/projects/ListProjectsPage';
import { ProjectDetailPage } from '@/pages/projects/ProjectDetailPage';
import { ProfilePage } from '@/pages/account/ProfilePage';
import { SecurityPage } from '@/pages/account/SecurityPage';
import { NotificationsPage } from '@/pages/NotificationsPage';
import { NotFoundPage } from '@/pages/NotFoundPage';
import { ProjectLayout, ProjectRouteGuard } from '@/components/layout/ProjectLayout';
import { VaultPage } from '@/pages/projects/VaultPage';
import { AccessPage } from '@/pages/projects/AccessPage';
import { ActivityPage } from '@/pages/projects/ActivityPage';
import { ProjectMembersPage } from '@/pages/projects/ProjectMembersPage';
import { ProjectSettingsPage } from '@/pages/projects/ProjectSettingsPage';

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <OrganizationProvider>
          <ToastProvider>
            <Routes>
          {/* Public et identité (cf. §9 du cahier des charges) */}
          <Route path="/connexion" element={<LoginPage />} />
          <Route path="/inscription" element={<RegisterPage />} />
          <Route path="/mot-de-passe-oublie" element={<ForgotPasswordPage />} />
          <Route path="/reinitialisation" element={<ResetPasswordPage />} />
          <Route path="/invitation" element={<AcceptInvitationPage />} />

          {/* Compte, organisations, projets, coffre, accès, activité */}
          <Route element={<ProtectedRoute />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/organisations" element={<ListOrganizationsPage />} />
              <Route path="/organisations/:orgId" element={<OrganizationDetailPage />} />
              <Route path="/projets" element={<ListProjectsPage />} />
              <Route path="/projets/:projectId" element={<ProjectLayout />}>
                <Route index element={<ProjectDetailPage />} />
                <Route path="coffre/:envId" element={<ProjectRouteGuard capability="metadata"><VaultPage /></ProjectRouteGuard>} />
                <Route path="acces" element={<ProjectRouteGuard capability="access"><AccessPage /></ProjectRouteGuard>} />
                <Route path="activite" element={<ProjectRouteGuard capability="activity"><ActivityPage /></ProjectRouteGuard>} />
                <Route path="membres" element={<ProjectRouteGuard capability="members"><ProjectMembersPage /></ProjectRouteGuard>} />
                <Route path="parametres" element={<ProjectRouteGuard capability="manage"><ProjectSettingsPage /></ProjectRouteGuard>} />
              </Route>
              <Route path="/profil" element={<ProfilePage />} />
              <Route path="/securite" element={<SecurityPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
            </Route>
          </Route>

          <Route path="/accueil" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </ToastProvider>
        </OrganizationProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
