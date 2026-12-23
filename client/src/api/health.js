const API_BASE_URL = import.meta.env.VITE_API_BASE_URL;

export async function fetchHealth() {
  if (!API_BASE_URL) {
    throw new Error('VITE_API_BASE_URL is not set. Copy client/.env.example to client/.env.');
  }

  const res = await fetch(`${API_BASE_URL}/api/health`);
  const body = await res.json().catch(() => null);

  if (!res.ok) {
    throw new Error(body?.error?.message ?? `Health check failed with status ${res.status}`);
  }

  return body;
}
