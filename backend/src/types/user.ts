export interface AuthUser {
  id: string;
  name: string;
  normalizedEmail: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
}
