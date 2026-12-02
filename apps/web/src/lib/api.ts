/** Every API call goes through /api: the Vite proxy in dev, the same origin in prod. */
export const API_BASE = "/api";

export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}
