export interface SafeApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  error: string | null;
}

/**
 * Safely executes fetch() and parses JSON responses without crashing when a proxy,
 * reverse gateway, or error page returns HTML/plain text (e.g. "The page could not...").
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
    };
  }

  const trimmed = rawText.trim();
  if (!trimmed) {
    if (res.ok) {
      return { ok: true, status: res.status, data: {} as T, error: null };
    }
    return {
      ok: false,
      status: res.status,
      data: null,
      error: `Server returned an empty error response (HTTP ${res.status}).`,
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
      };
    }
    return { ok: true, status: res.status, data: parsed, error: null };
  } catch {
    const looksLikeHtmlOrPageError =
      trimmed.startsWith('<') ||
      trimmed.toLowerCase().startsWith('the page') ||
      trimmed.toLowerCase().includes('not found') ||
      trimmed.toLowerCase().includes('bad gateway');
    return {
      ok: false,
      status: res.status,
      data: null,
      error: looksLikeHtmlOrPageError
        ? `Server API is temporarily unavailable (HTTP ${res.status || 503}). Please reload or try again in a moment.`
        : `Unexpected server response (HTTP ${res.status}). Please try again.`,
    };
  }
}
