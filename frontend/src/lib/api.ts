export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

const BASE_URL: string = import.meta.env.VITE_API_URL ?? '/api/v1';

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
}

interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    fields?: Record<string, string>;
  };
}

/**
 * Client HTTP unique de la SPA :
 * - `credentials: 'include'` pour l'envoi du cookie httpOnly de session ;
 * - en-tête anti-CSRF `X-Requested-With` sur toutes les requêtes (exigé par
 *   le backend sur les mutations) ;
 * - erreurs normalisées en ApiError (code, message, erreurs de champ Zod).
 */
export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body } = options;

  let response: Response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      credentials: 'include',
      headers: {
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        'X-Requested-With': 'XMLHttpRequest',
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  } catch {
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Impossible de joindre l’API. Vérifiez que le serveur backend est démarré.',
    );
  }

  const payload: unknown = await response.json().catch(() => null);

  if (!response.ok) {
    const detail = (payload as ApiErrorPayload | null)?.error;
    throw new ApiError(
      response.status,
      detail?.code ?? 'UNKNOWN_ERROR',
      detail?.message ?? 'Une erreur est survenue.',
      detail?.fields,
    );
  }

  return payload as T;
}
