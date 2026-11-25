import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider } from '@/context/auth-context';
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

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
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
              <Route path="/projets/:projectId" element={<ProjectDetailPage />} />
              <Route path="/profil" element={<ProfilePage />} />
              <Route path="/securite" element={<SecurityPage />} />
              <Route path="/notifications" element={<NotificationsPage />} />
            </Route>
          </Route>

          <Route path="/accueil" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFoundPage />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
