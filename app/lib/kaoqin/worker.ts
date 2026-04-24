const BASE =
  process.env.PYTHON_SERVICE_URL ||
  process.env.KAOQIN_WORKER_URL ||
  "http://localhost:8811";

export const WORKER_URL = `${BASE}/kaoqin`;

export async function workerFetch(
  path: string,
  init?: RequestInit,
): Promise<Response> {
  return fetch(`${WORKER_URL}${path}`, init);
}
