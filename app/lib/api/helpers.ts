import { NextResponse } from 'next/server';

/** 成功响应 */
export function ok<T extends Record<string, unknown>>(data: T) {
  return NextResponse.json({ ok: true, ...data });
}

/** 客户端错误响应 */
export function fail(error: string, status = 400) {
  return NextResponse.json({ ok: false, error }, { status });
}

/** 服务端错误响应 */
export function serverError(e: unknown) {
  const message = e instanceof Error ? e.message : 'unknown error';
  return NextResponse.json({ ok: false, error: message }, { status: 500 });
}
