import "dotenv/config";
for (const k of ["TMS_BASE_URL", "TMS_API_KEY"]) {
  if (!process.env[k]) throw new Error(`Missing env var ${k}. Is server/.env loaded?`);
}

const GAP_MS = 2100; // 30 req/min per key = one per 2s, small safety margin
const nextFree = new Map<string, number>(); // one schedule per API key
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function waitTurn(key: string) {
  const now = Date.now();
  const at = Math.max(now, nextFree.get(key) ?? 0);
  nextFree.set(key, at + GAP_MS); // reserved synchronously, so no race
  if (at > now) await sleep(at - now);
}

export class UnknownOutcomeError extends Error {} // a write may or may not have happened
export class TmsError extends Error {
  constructor(public status: number, msg: string) { super(msg); }
}

export async function tmsRequest<T>(
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  opts: { key: string; body?: unknown; headers?: Record<string, string> },
  baseUrl = process.env.TMS_BASE_URL!,
): Promise<T> {
  const isRead = method === "GET";
  const maxAttempts = isRead ? 5 : 3;

  for (let attempt = 1; ; attempt++) {
    await waitTurn(opts.key);
    let res: Response | undefined;
    try {
      res = await fetch(baseUrl + path, {
        method,
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${opts.key}`,
          ...opts.headers,
        },
        body: opts.body ? JSON.stringify(opts.body) : undefined,
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      console.error("fetch failed:", (e as any)?.cause ?? e);
      if (!isRead) throw new UnknownOutcomeError(`${method} ${path}: no response`);
    }

    if (res?.ok) return (await res.json()) as T;

    const status = res?.status ?? 0;
    if (status === 429) {
      const wait = Number(res!.headers.get("retry-after")) * 1000 || GAP_MS * 2;
      await sleep(wait);
      if (attempt >= maxAttempts + 3) throw new TmsError(429, "rate limited");
      continue;
    }
    if (status >= 500 || status === 0) {
      if (!isRead) throw new UnknownOutcomeError(`${method} ${path}: ${status}`);
      if (attempt >= maxAttempts) throw new TmsError(status, "server errors");
      await sleep(Math.min(1000 * 2 ** attempt, 15_000) * (0.5 + Math.random()));
      continue;
    }
    throw new TmsError(status, `${method} ${path} failed: ${await res!.text()}`);
  }
}