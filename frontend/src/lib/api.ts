const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000/api';

/** In-memory access token — never written to localStorage / sessionStorage */
let accessToken: string | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

const getHeaders = (): HeadersInit => {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  return headers;
};


async function parseJsonSafe(res: Response): Promise<unknown> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

function formatValidationDetail(detailItem: unknown): string | undefined {
  if (!detailItem || typeof detailItem !== 'object' || !('msg' in detailItem)) {
    return undefined;
  }

  const { loc, msg } = detailItem as { loc?: unknown; msg: unknown };
  const rawMsg = String(msg ?? '').trim();
  if (!rawMsg) {
    return undefined;
  }

  const cleanMsg = rawMsg.replace(/^Value error,\s*/, '').trim() || rawMsg;

  if (Array.isArray(loc)) {
    const fieldParts = loc
      .filter((part, index) => !(index === 0 && (part === 'body' || part === 'query' || part === 'path')))
      .map((part) => String(part).trim())
      .filter(Boolean);

    if (fieldParts.length > 0) {
      return `${fieldParts.join('.')}: ${cleanMsg}`;
    }
  }

  return cleanMsg;
}

const customFetch = async <T = unknown>(endpoint: string, options: RequestInit = {}): Promise<T> => {
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = {
    ...getHeaders(),
    ...(options.headers as Record<string, string> | undefined),
  };

  const mergedOptions: RequestInit = {
    ...options,
    headers,
    credentials: 'omit', // Clerk uses Bearer token, we don't need cookies here
  };

  const res = await fetch(url, mergedOptions);

  if (!res.ok) {
    const err = (await parseJsonSafe(res)) as { message?: string; detail?: unknown };
    const detailMsg = Array.isArray(err.detail) ? formatValidationDetail(err.detail[0]) : undefined;
    const detailMessage = typeof err.detail === 'string'
      ? err.detail
      : detailMsg;
    throw new ApiError(detailMessage || err.message || 'API request failed', res.status);
  }

  if (res.status === 204) return null as T;
  return res.json() as Promise<T>;
};

export const api = {
  get<T = unknown>(endpoint: string): Promise<T> {
    return customFetch<T>(endpoint, { method: 'GET' });
  },

  post<T = unknown>(endpoint: string, data?: unknown, headers?: HeadersInit): Promise<T> {
    return customFetch<T>(endpoint, {
      method: 'POST',
      body: data !== undefined ? JSON.stringify(data) : undefined,
      headers,
    });
  },

  put<T = unknown>(endpoint: string, data?: unknown, headers?: HeadersInit): Promise<T> {
    return customFetch<T>(endpoint, {
      method: 'PUT',
      body: data !== undefined ? JSON.stringify(data) : undefined,
      headers,
    });
  },

  delete<T = unknown>(endpoint: string): Promise<T> {
    return customFetch<T>(endpoint, { method: 'DELETE' });
  },
};
