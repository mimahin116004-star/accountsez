export interface SafeApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
  apiUnavailable?: boolean;
}

/**
 * Safely executes fetch() and parses JSON responses without crashing when a proxy,
 * reverse gateway, static host, or error page returns HTML/plain text (e.g. "The page could not...").
 * Sets `apiUnavailable: true` when offline (status 0) or when a non-JSON 404/405/502+ response
 * indicates the Express `/api` backend is not mounted on the current host.
 */
export async function safeFetchJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<SafeApiResult<T>> {
  let res: Response;
  try {
    res = await fetch(input, init);
  } catch {
    return {
      ok: false,
      status: 0,
      data: null,
      error: 'Unable to reach server. Please check your internet connection and try again.',
      apiUnavailable: true,
    };
  }

  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Server response could not be read (HTTP ${res.status}).`,
      apiUnavailable: res.status === 404 || res.status >= 502,
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    if (res.ok) {
      return { ok: true, status: res.status, data: {} as T, error: null, apiUnavailable: false };
    }
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Server returned an empty error response (HTTP ${res.status}).`,
      apiUnavailable: res.status === 404 || res.status === 405 || res.status >= 502,
    };
  }

  try {
    const parsed = JSON.parse(trimmed) as T & { error?: string; message?: string };
    if (!res.ok) {
      return {
        ok: false,
        status: res.status,
        data: parsed,
        error: parsed?.error || parsed?.message || `Request failed (HTTP ${res.status}).`,
        apiUnavailable: false,
      };
    }
    return { ok: true, status: res.status, data: parsed, error: null, apiUnavailable: false };
  } catch {
    const looksLikeHtmlOrPageError =
      trimmed.startsWith('<') ||
      trimmed.toLowerCase().startsWith('the page') ||
      trimmed.toLowerCase().includes('not found') ||
      trimmed.toLowerCase().includes('bad gateway');
    const backendMissing =
      res.status === 404 || res.status === 405 || res.status >= 502 || looksLikeHtmlOrPageError;
    return {
      ok: false,
      status: res.status,
      data: null,
      error: looksLikeHtmlOrPageError
        ? `Server API is temporarily unavailable (HTTP ${res.status || 503}). Please reload or try again in a moment.`
        : `Unexpected server response (HTTP ${res.status}). Please try again.`,
      apiUnavailable: backendMissing,
    };
  }
}
