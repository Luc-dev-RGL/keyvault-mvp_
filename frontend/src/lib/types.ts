export interface User {
  id: string;
  name: string;
  normalizedEmail: string;
  status: 'ACTIVE' | 'SUSPENDED';
  createdAt: string;
}

export interface SessionInfo {
  id: string;
  createdAt: string;
  expiresAt: string;
}
