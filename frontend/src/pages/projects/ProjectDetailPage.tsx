import { Navigate } from 'react-router-dom';
import { useProject } from '@/components/layout/ProjectLayout';

export function ProjectDetailPage() {
  const { detail } = useProject();
  const { project, permissions } = detail;
  const activityUrl = `/projets/${project.id}/activite`;
  if (!permissions.includes('metadata')) {
    return <Navigate to={activityUrl} replace />;
  }
  const environmentId = project.environments[0]?.id;
  if (!environmentId) {
    return <Navigate to={permissions.includes('manage') ? `/projets/${project.id}/parametres` : activityUrl} replace />;
  }
  return <Navigate to={`/projets/${project.id}/coffre/${environmentId}`} replace />;
}
