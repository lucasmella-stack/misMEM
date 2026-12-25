// The server a local replica follows, seen through what it already publishes: the read-only
// viewer API to pull and the `capture` tool to push. Nothing here is new on the server side,
// so a replica can follow an older misMEM.
import { z } from "zod";

const PAGE_SIZE = 200;
const TIMEOUT_MS = 20_000;

const Stats = z.object({
  counts: z.object({ episodes: z.number(), memories: z.number(), traits: z.number(), consolidated: z.number() }),
  last: z.object({ id: z.string() }).nullable(),
});
// Old databases hold a few dates as ISO text: SQLite does not enforce the column type.
const Timestamp = z.union([z.number(), z.iso.datetime().transform((text) => Date.parse(text))]);
const Id = z.object({ id: z.string().min(1) });
const Base = Id.extend({ scope: z.string(), text: z.string(), created_at: Timestamp });
const RemoteMemory = Base.extend({
  details: z.string().nullable(),
  salience: z.number(),
  use_count: z.number(),
  last_accessed_at: Timestamp.nullable(),
});
const RemoteTrait = Base.extend({ strength: z.number(), polarity: z.string(), updated_at: Timestamp });

export type RemoteStats = z.infer<typeof Stats>;
export type RemoteEpisode = z.infer<typeof Base>;
export type RemoteMemory = z.infer<typeof RemoteMemory>;
export type RemoteTrait = z.infer<typeof RemoteTrait>;

/** Every row of a layer. `complete` is false when the server changed while it was being paged. */
export interface Listing<T> {
  rows: T[];
  /** Every id the server listed, readable or not: a row that cannot be read is still there. */
  present: ReadonlySet<string>;
  complete: boolean;
}

export interface Remote {
  /** Which server this is: a copy belongs to one. */
  origin: string;
  stats(): Promise<RemoteStats>;
  memories(): Promise<Listing<RemoteMemory>>;
  traits(): Promise<Listing<RemoteTrait>>;
  episodes(): Promise<Listing<RemoteEpisode>>;
  /** Stores an episode and returns the id the server knows it by. */
  capture(scope: string, body: string): Promise<string>;
}

/** The server answered and refused this request: sending the same thing again changes nothing. */
export class RejectedError extends Error {}

/** Refuses to send the credential in the clear: plain HTTP is only for this same machine. */
export function remoteBase(raw: string): string {
  const url = new URL(raw);
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.protocol !== "https:" && !(url.protocol === "http:" && loopback)) {
    throw new Error("MISMEM_SYNC_URL tiene que ser https (http sólo vale para esta misma máquina)");
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, "").replace(/\/mcp$/, "")}`;
}

/** A JSON-RPC answer may come framed as SSE, with the payload in a `data:` line. */
function rpcPayload(body: string): unknown {
  const line = body.split("\n").find((l) => l.startsWith("data: "));
  return JSON.parse(line ? line.slice(6) : body);
}

const Captured = z.object({
  result: z.object({ isError: z.boolean().optional(), content: z.array(z.object({ text: z.string() })).min(1) }),
});

export function httpRemote(rawUrl: string, authHeader: string | undefined): Remote {
  const base = remoteBase(rawUrl);
  const auth: Record<string, string> = authHeader ? { authorization: authHeader } : {};

  async function send(path: string, init: RequestInit = {}): Promise<Response> {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: { ...auth, ...(init.headers as Record<string, string> | undefined) },
      // A redirect to a sign-in page would answer 200 with HTML.
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) return res;
    const refused = [400, 413, 422].includes(res.status);
    throw refused ? new RejectedError(`HTTP ${res.status}`) : new Error(`HTTP ${res.status}`);
  }

  async function list<T extends { id: string }>(path: string, field: string, row: z.ZodType<T>): Promise<Listing<T>> {
    const byId = new Map<string, T>();
    const present = new Set<string>();
    const totals = new Set<number>();
    for (let offset = 0; ; offset += PAGE_SIZE) {
      const before = present.size;
      const page = (await (await send(`${path}limit=${PAGE_SIZE}&offset=${offset}`)).json()) as Record<string, unknown>;
      const rows = z.array(Id.loose()).parse(page[field]);
      totals.add(z.number().parse(page.total));
      for (const raw of rows) {
        present.add(raw.id);
        // One odd row must not leave thousands out.
        const item = row.safeParse(raw);
        if (item.success) byId.set(raw.id, item.data);
      }
      // Nothing new in a full page: this server does not know how to page.
      if (rows.length < PAGE_SIZE || present.size === before) break;
    }
    return { rows: [...byId.values()], present, complete: totals.size === 1 && totals.has(present.size) };
  }

  return {
    origin: base,
    stats: async () => Stats.parse(await (await send("/api/stats")).json()),
    memories: () => list("/api/memories?", "memories", RemoteMemory),
    traits: () => list("/api/recent?layer=trait&", "rows", RemoteTrait),
    episodes: () => list("/api/recent?layer=episode&pending=1&", "rows", Base),
    capture: async (scope, body) => {
      const res = await send("/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name: "capture", arguments: { scope, body } },
        }),
      });
      const { result } = Captured.parse(rpcPayload(await res.text()));
      const text = result.content[0]?.text ?? "";
      if (result.isError) throw new RejectedError(text.slice(0, 200));
      return z.object({ id: z.string().min(1) }).parse(JSON.parse(text)).id;
    },
  };
}
