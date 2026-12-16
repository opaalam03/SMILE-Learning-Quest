import { auth } from './firebase';

let memoryToken: string | null = null;
let tokenType: 'classroom' | 'firebase' | null = null;

export function setAuthToken(token: string | null, type: 'classroom' | 'firebase' | null = null) {
  const cleaned = typeof token === 'string' ? token.trim() : '';
  if (!cleaned || cleaned === 'null' || cleaned === 'undefined') {
    memoryToken = null;
    tokenType = null;
    return;
  }
  memoryToken = cleaned;
  tokenType = type;
}

export async function getActiveToken(forceRefresh = false): Promise<string | null> {
  if (tokenType === 'firebase' && auth.currentUser) {
    try {
      const fresh = await auth.currentUser.getIdToken(forceRefresh);
      if (fresh && fresh.split('.').length === 3) {
        memoryToken = fresh;
        return fresh;
      }
    } catch {
      // fall through to cached token if still valid JWT
    }
    return memoryToken && memoryToken.split('.').length === 3 ? memoryToken : null;
  }
  return memoryToken;
}

export class ApiError extends Error {
  status: number;
  isUnavailable: boolean;

  constructor(message: string, status = 0, isUnavailable = false) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.isUnavailable = isUnavailable;
  }
}

export function isApiUnavailableError(err: unknown): boolean {
  if (err instanceof ApiError && err.isUnavailable) {
    return true;
  }
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('Database server belum terhubung') ||
    msg.includes('Database sedang disiapkan') ||
    msg.includes('Layanan API server tidak ditemukan') ||
    msg.includes('Failed to fetch') ||
    msg.includes('NetworkError') ||
    msg.includes('NOT_FOUND') ||
    msg.includes('(503)') ||
    msg.includes('(502)') ||
    msg.includes('(504)')
  );
}

function isRawPlatformErrorBody(status: number, parsedJson: boolean, text: string): boolean {
  if (parsedJson) return false;
  const trimmed = text.trim();
  if (!trimmed) return status === 404 || status >= 500;
  return (
    status === 404 ||
    trimmed.includes('NOT_FOUND') ||
    trimmed.includes('The page could not be found') ||
    trimmed.startsWith('<!DOCTYPE') ||
    trimmed.startsWith('<!doctype') ||
    trimmed.startsWith('<html') ||
    trimmed.startsWith('Cannot POST ') ||
    trimmed.startsWith('Cannot GET ')
  );
}

export async function apiFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const token = await getActiveToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  let res: Response;
  try {
    res = await fetch(url, { ...options, headers });
  } catch {
    throw new ApiError(
      'Tidak dapat terhubung ke server API. Periksa koneksi internet Anda.',
      0,
      true,
    );
  }

  const text = await res.text();
  let data: unknown = {};
  let parsedJson = false;
  if (text) {
    try {
      data = JSON.parse(text);
      parsedJson = true;
    } catch {
      data = { error: text };
    }
  }

  if (!res.ok) {
    const rawMissing = isRawPlatformErrorBody(res.status, parsedJson, text);
    const serverErrText = parsedJson ? (data as { error?: string })?.error : undefined;
    const isUnavailable =
      rawMissing ||
      res.status === 502 ||
      res.status === 503 ||
      res.status === 504 ||
      Boolean(
        serverErrText &&
          (serverErrText.includes('Database server belum terhubung') ||
            serverErrText.includes('Database sedang disiapkan')),
      );

    const cleanMsg = rawMissing
      ? `Layanan API server tidak ditemukan (${res.status}).`
      : serverErrText || `Permintaan gagal (${res.status}).`;
    throw new ApiError(cleanMsg, res.status, isUnavailable);
  }

  if (res.status !== 204 && !parsedJson) {
    throw new ApiError('Respons server tidak valid. Silakan muat ulang atau coba lagi.', res.status, true);
  }
  return data as T;
}
