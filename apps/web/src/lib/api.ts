const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:4000/api/v1";

export function getAccessToken() {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem("gatherly_access_token");
}

export function setAccessToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.sessionStorage.setItem("gatherly_access_token", token);
  else window.sessionStorage.removeItem("gatherly_access_token");
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  async function send() {
    const headers = new Headers(options.headers);
    if (options.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
    const token = getAccessToken();
    if (token) headers.set("Authorization", `Bearer ${token}`);
    return fetch(`${API_URL}${path}`, { ...options, headers, credentials: "include" });
  }
  let response = await send();
  if (response.status === 401 && !path.startsWith("/auth/")) {
    const refreshed = await fetch(`${API_URL}/auth/refresh`, { method: "POST", credentials: "include" });
    if (refreshed.ok) {
      const session = await refreshed.json() as { accessToken: string };
      setAccessToken(session.accessToken);
      response = await send();
    }
  }
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.error ?? `Request failed (${response.status})`);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export { API_URL };
