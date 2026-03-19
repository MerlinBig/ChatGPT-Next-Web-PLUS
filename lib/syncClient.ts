import { NextResponse } from 'next/server';

const BASE = process.env.SYNC_API_BASE?.replace(/\/$/, '');
const ENABLED = (process.env.SYNC_API_ENABLED ?? 'true') !== 'false' && !!BASE;
const DEFAULT_TIMEOUT_MS = Number(process.env.SYNC_API_TIMEOUT_MS ?? 500);
const LOG_LEVEL = (process.env.SYNC_API_LOG ?? 'warn').toLowerCase(); // debug|info|warn|error

type Level = 'debug' | 'info' | 'warn' | 'error';
const LEVEL_ORDER: Record<Level, number> = { debug: 10, info: 20, warn: 30, error: 40 };
function shouldLog(level: Level) {
  const current = (LEVEL_ORDER as any)[LOG_LEVEL as Level] ?? LEVEL_ORDER.warn;
  return LEVEL_ORDER[level] >= current;
}
function log(level: Level, ...args: any[]) {
  if (!shouldLog(level)) return;
  const pfx = `[SYNC:${level.toUpperCase()}]`;
  (console[level] || console.log)(pfx, ...args);
}

function buildUrl(path: string, params: Record<string, string | null | undefined>) {
  if (!BASE) return '';
  const usp = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v).length > 0) {
      usp.set(k, String(v));
    }
  });
  const url = `${BASE}${path}?${usp.toString()}`;
  log('debug', 'buildUrl', { path, params, url });
  return url;
}

async function postWithTimeout(url: string, timeoutMs = DEFAULT_TIMEOUT_MS) {
  if (!ENABLED || !url) {
    log('info', 'sync skipped (disabled or no base)', { ENABLED, BASE });
    return { ok: false, skipped: true } as const;
  }
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);
  const start = Date.now();
  try {
    log('info', 'POST start', { url, timeoutMs });
    const res = await fetch(url, { method: 'POST', signal: ctrl.signal });
    const duration = Date.now() - start;
    log(res.ok ? 'info' : 'warn', 'POST done', { status: res.status, ok: res.ok, durationMs: duration, url });
    return { ok: res.ok, status: res.status } as const;
  } catch (e: any) {
    const duration = Date.now() - start;
    const isAbort = e?.name === 'AbortError';
    log(isAbort ? 'warn' : 'error', 'POST error', { url, durationMs: duration, error: String(e?.message || e) });
    return { ok: false, status: 0 } as const;
  } finally {
    clearTimeout(id);
  }
}

// JSON POST with body and response parsing
async function postJsonWithTimeout<T = any>(url: string, body: any, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<{ ok: boolean; status: number; data?: T } | { ok: false; status: 0 } | { ok: false; skipped: true }>{
  if (!ENABLED || !url) {
    log('info', 'sync skipped (disabled or no base)', { ENABLED, BASE });
    return { ok: false, skipped: true } as const;
  }
  const ctrl = new AbortController();
  const id = setTimeout(() => ctrl.abort(), timeoutMs);
  const start = Date.now();
  try {
    log('info', 'POST JSON start', { url, timeoutMs, bodyPreview: JSON.stringify(body).slice(0, 200) });
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body ?? {}),
    });
    const duration = Date.now() - start;
    let data: any = undefined;
    try {
      data = await res.json();
    } catch (e) {
      log('warn', 'POST JSON parse failed', { url, durationMs: duration, status: res.status });
    }
    log(res.ok ? 'info' : 'warn', 'POST JSON done', { status: res.status, ok: res.ok, durationMs: duration, url });
    return { ok: res.ok, status: res.status, data } as const;
  } catch (e: any) {
    const duration = Date.now() - start;
    const isAbort = e?.name === 'AbortError';
    log(isAbort ? 'warn' : 'error', 'POST JSON error', { url, durationMs: duration, error: String(e?.message || e) });
    return { ok: false, status: 0 } as const;
  } finally {
    clearTimeout(id);
  }
}

function fireAndForget(task: () => Promise<any>) {
  queueMicrotask(() => {
    task()
      .then((r) => log('debug', 'FF success', r ?? {}))
      .catch((e) => log('warn', 'FF error (ignored)', String(e?.message || e)));
  });
}

export const SyncAPI = {
  ssoLogin: async (idCard: string | null | undefined) => {
    const url = buildUrl('/api/sso/login', { idCard: idCard ?? undefined });
    return postWithTimeout(url);
  },
  ssoLogout: async (idCard: string | null | undefined) => {
    const url = buildUrl('/api/sso/loginOut', { idCard: idCard ?? undefined });
    return postWithTimeout(url);
  },
  // Call SSO login endpoint and try to extract an integration token/code
  ssoLoginGetIntegrationCode: async (idCard: string | null | undefined): Promise<{ ok: boolean; code?: string } | { ok: false; skipped: true }> => {
    const url = BASE ? `${BASE}/api/sso/login` : '';
    const res = await postJsonWithTimeout<any>(url, { idCard: idCard ?? undefined });
    if ((res as any)?.skipped) return { ok: false, skipped: true } as const;
    if (!res || !('ok' in res) || !res.ok) return { ok: false } as const;

    const raw = (res as any).data;
    // Priority 1: data is the code string directly
    if (typeof raw === 'string' && raw.length > 0) {
      return { ok: true, code: raw } as const;
    }
    const data = raw ?? {};
    // Priority 2: top-level data.data is the code string
    if (typeof (data as any)?.data === 'string' && (data as any).data.length > 0) {
      return { ok: true, code: (data as any).data } as const;
    }
    // Fallbacks: integrationCode | integration_code | token | code
    const code = data?.integrationCode ?? data?.integration_code ?? data?.token ?? data?.code ?? null;
    if (typeof code === 'string' && code.length > 0) {
      return { ok: true, code } as const;
    }
    const nested = data?.data ?? {};
    const code2 = nested?.integrationCode ?? nested?.integration_code ?? nested?.token ?? nested?.code ?? null;
    if (typeof code2 === 'string' && code2.length > 0) {
      return { ok: true, code: code2 } as const;
    }
    const apiCode = (raw as any)?.code;
    const logLevel: 'info' | 'warn' = typeof apiCode === 'number' && apiCode !== 0 ? 'info' : 'warn';
    log(logLevel, 'ssoLoginGetIntegrationCode: no code field found', { data: JSON.stringify(raw).slice(0, 300) });
    return { ok: true } as const;
  },
  ff: {
    ssoLogin: (idCard?: string | null) => fireAndForget(() => SyncAPI.ssoLogin(idCard ?? null)),
    ssoLogout: (idCard?: string | null) => fireAndForget(() => SyncAPI.ssoLogout(idCard ?? null)),
  }
};

export function ensureSyncBaseOrWarn() {
  if (!ENABLED) console.warn('External sync disabled or SYNC_API_BASE not set. Skipping.');
}
