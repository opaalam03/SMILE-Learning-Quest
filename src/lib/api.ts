import { auth } from './firebase';

let memoryToken: string | null = null;
let tokenType: 'classroom' | 'firebase' | null = null;

export function setAuthToken(token: string | null, type: 'classroom' | 'firebase' | null = null) {
  memoryToken = token;
  tokenType = type;
}

export async function getActiveToken(): Promise<string | null> {
  if (tokenType === 'firebase' && auth.currentUser) {
    try {
      const fresh = await auth.currentUser.getIdToken();
      memoryToken = fresh;
      return fresh;
    } catch {
      return memoryToken;
    }
  }
  return memoryToken;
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

  const res = await fetch(url, { ...options, headers });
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
    const errMsg =
      (data as { error?: string })?.error || `Permintaan gagal (${res.status}).`;
    throw new Error(errMsg);
  }
  if (res.status !== 204 && !parsedJson) {
    throw new Error('Respons server tidak valid. Silakan muat ulang atau coba lagi.');
  }
  return data as T;
}
