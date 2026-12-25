import { createServer as createHttpServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import type { Database as DB } from "better-sqlite3";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsolidationJob } from "../src/consolidation/job.js";
import { LoginAttempts } from "../src/http/login.js";
import { createRequestHandler } from "../src/http/routes.js";
import { ForgetConfirmations } from "../src/http/viewer/actions.js";
import { capture } from "../src/memory/capture.js";
import { consolidate } from "../src/memory/consolidate.js";
import { crystallize } from "../src/memory/crystallize.js";
import { recall } from "../src/recall/recall.js";
import { embedPendingMemories, type BackfillStats } from "../src/embeddings/store.js";
import { createServer } from "../src/server-core.js";
import { openDb } from "../src/store/db.js";
import { httpRemote, RejectedError, remoteBase, type Remote } from "../src/sync/remote.js";
import { SyncWorker } from "../src/sync/worker.js";

// The other side is a real misMEM over HTTP: a replica depends on what an existing server
// already answers, and a hand-made fake would only repeat this module's own assumptions.

const AUTH = { user: "brain", pass: "s3cret" };
const HEADER = `Basic ${Buffer.from("brain:s3cret").toString("base64")}`;
const MINUTE = 60_000;

let remoteDb: DB;
let db: DB;
let http: Server;
let url: string;
let clock: number;
const NOTHING: BackfillStats = {
  pending: 0,
  embedded: 0,
  reembedded: 0,
  failed: 0,
  layers: { pending: 0, embedded: 0, failed: 0, discarded: 0 },
};
const embed = vi.fn<typeof embedPendingMemories>();

async function serve(source: DB, port = 0): Promise<Server> {
  const handler = createRequestHandler({
    db: source,
    auth: AUTH,
    allowedHosts: [],
    maxBodyBytes: 100_000,
    job: new ConsolidationJob(source),
    allowDelete: false,
    confirmations: new ForgetConfirmations(),
    attempts: new LoginAttempts(),
    loginCss: "",
    loginAssets: new Map(),
    serveUi: (res) => res.end(),
    handleMcp: async (req, res, body) => {
      const mcp = createServer(source);
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, body);
    },
  });
  const server = createHttpServer((req, res) => void handler(req, res));
  await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
  return server;
}
const close = (server: Server): Promise<void> =>
  new Promise((done) => {
    server.closeAllConnections();
    server.close(() => done());
  });

beforeEach(async () => {
  vi.stubEnv("MISMEM_EMBEDDINGS", "off");
  remoteDb = openDb(":memory:");
  db = openDb(":memory:");
  http = await serve(remoteDb);
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  clock = Date.now();
  embed.mockReset();
  embed.mockResolvedValue(NOTHING);
});
afterEach(async () => {
  await close(http);
  vi.unstubAllEnvs();
});

const worker = (remote: Remote = httpRemote(url, HEADER)): SyncWorker => new SyncWorker(db, remote, () => clock, embed);
const texts = (source: DB, query: string): string[] => recall(source, { query, limit: 20 }).hits.map((hit) => hit.text);
const ids = (source: DB, table: string): string[] =>
  (source.prepare(`SELECT id FROM ${table} ORDER BY id`).all() as Array<{ id: string }>).map((row) => row.id);

function memory(source: DB, gist: string, scope = "tienda"): string {
  const { id } = capture(source, { scope, body: `origen de ${gist}` });
  return consolidate(source, { source_episode_ids: [id], gist, scope }).memory_id;
}

describe("la copia local", () => {
  it("trae las tres capas y las encuentra al buscar", async () => {
    const a = memory(remoteDb, "el descuento por volumen arranca en diez unidades");
    const b = memory(remoteDb, "los precios van con IVA incluido");
    crystallize(remoteDb, { evidence_memory_ids: [a, b], name: "cuida los precios", scope: "tienda" });
    capture(remoteDb, { scope: "tienda", body: "falta revisar el carrito" });
    const sync = worker();
    expect(sync.status()).toMatchObject({ ready: false, pulled_at: null });

    await sync.round();

    expect(sync.status()).toEqual({
      enabled: true,
      ready: true,
      semantic: false,
      pulled_at: clock,
      pending: 0,
      last_error: null,
    });
    expect(ids(db, "memories")).toEqual(ids(remoteDb, "memories"));
    expect(ids(db, "traits")).toEqual(ids(remoteDb, "traits"));
    expect(texts(db, "descuento volumen")).toContain("el descuento por volumen arranca en diez unidades");
    expect(texts(db, "carrito")).toEqual(["falta revisar el carrito"]);
  });

  it("pasa de página: ninguna memoria queda afuera", async () => {
    for (let i = 0; i < 205; i++) memory(remoteDb, `regla número ${i}`);
    await worker().round();
    expect(ids(db, "memories")).toEqual(ids(remoteDb, "memories"));
  });

  it("lo escrito sin red se guarda, se encuentra y sube una sola vez al volver", async () => {
    await worker().round();
    const port = Number(new URL(url).port);
    await close(http);
    capture(db, { scope: "tienda", body: "en el tren anoté cambiar el banner" });
    const sync = worker();
    clock += 10 * MINUTE;
    await sync.round();
    expect(sync.status()).toMatchObject({ ready: true, pending: 1 });
    expect(sync.status().last_error).toBeTruthy();
    expect(texts(db, "banner")).toEqual(["en el tren anoté cambiar el banner"]);

    http = await serve(remoteDb, port);
    for (let i = 0; i < 3; i++) {
      clock += 10 * MINUTE;
      await sync.round();
    }
    expect(sync.status()).toMatchObject({ pending: 0, last_error: null });
    expect(texts(remoteDb, "banner")).toEqual(["en el tren anoté cambiar el banner"]);
    // The same episode on both sides, not two copies of it.
    expect(ids(db, "episodes")).toEqual(ids(remoteDb, "episodes"));
  });

  it("lo que ya estaba en los dos lados no se duplica", async () => {
    capture(remoteDb, { scope: "tienda", body: "el mismo apunte" });
    await worker().round();
    // Written on the server and here before either heard of the other.
    capture(remoteDb, { scope: "tienda", body: "apunte simultáneo" });
    capture(db, { scope: "tienda", body: "apunte simultáneo" });
    clock += 10 * MINUTE;
    await worker().round();
    expect(ids(db, "episodes")).toEqual(ids(remoteDb, "episodes"));
  });

  it("sigue lo que el servidor consolida, corrige y olvida", async () => {
    const kept = memory(remoteDb, "el envío es gratis");
    const gone = memory(remoteDb, "la tienda cierra los lunes");
    const { id: pending } = capture(remoteDb, { scope: "tienda", body: "apunte suelto" });
    const sync = worker();
    await sync.round();

    consolidate(remoteDb, { source_episode_ids: [pending], gist: "resumen nuevo", scope: "tienda" });
    remoteDb.prepare("UPDATE memories SET gist = ? WHERE id = ?").run("el envío cuesta cinco euros", kept);
    clock += 10 * MINUTE;
    await sync.round();
    expect(ids(db, "episodes")).toEqual([]);
    expect(ids(db, "memories")).toEqual(ids(remoteDb, "memories"));

    remoteDb.prepare("DELETE FROM memories WHERE id = ?").run(gone);
    clock += 10 * MINUTE;
    await sync.round();
    expect(ids(db, "memories")).toEqual(ids(remoteDb, "memories"));
    expect(texts(db, "envío")).toEqual(["el envío cuesta cinco euros"]);
    expect(texts(db, "gratis")).toEqual([]);
  });

  it("una corrección que no cambia la cantidad llega igual, en la lectura completa", async () => {
    const id = memory(remoteDb, "el color es verde");
    const sync = worker();
    await sync.round();
    remoteDb.prepare("UPDATE memories SET gist = 'el color es azul' WHERE id = ?").run(id);
    clock += 10 * MINUTE;
    await sync.round();
    expect(texts(db, "color")).toEqual(["el color es verde"]);
    clock += 7 * 60 * MINUTE;
    await sync.round();
    expect(texts(db, "color")).toEqual(["el color es azul"]);
  });

  it("si el servidor aparece vacío, la copia no se borra", async () => {
    for (let i = 0; i < 25; i++) memory(remoteDb, `recuerdo ${i}`);
    const sync = worker();
    await sync.round();
    remoteDb.exec("DELETE FROM episodes; DELETE FROM memories");
    clock += 10 * MINUTE;
    await sync.round();
    expect(ids(db, "memories")).toHaveLength(25);
    expect(sync.status().last_error).toMatch(/no se borra nada/);
  });

  it("con el servidor cambiando a mitad de la lectura no borra ni da por hecha la primera copia", async () => {
    memory(remoteDb, "uno");
    const real = httpRemote(url, HEADER);
    let whole = false;
    const sync = worker({ ...real, memories: async () => ({ ...(await real.memories()), complete: whole }) });
    await sync.round();
    expect(sync.status().ready).toBe(false);
    whole = true;
    await sync.round();
    expect(sync.status().ready).toBe(true);

    remoteDb.exec("DELETE FROM memories");
    memory(remoteDb, "dos");
    memory(remoteDb, "tres");
    whole = false;
    clock += 10 * MINUTE;
    await sync.round();
    expect(ids(db, "memories")).toHaveLength(3);
    // The server did not move again, but this copy never got its whole list.
    whole = true;
    clock += 10 * MINUTE;
    await sync.round();
    expect(ids(db, "memories")).toEqual(ids(remoteDb, "memories"));
  });

  it("un episodio que el servidor rechaza no frena a los demás ni a la bajada", async () => {
    memory(remoteDb, "algo para bajar");
    capture(db, { scope: "tienda", body: "x".repeat(200_000) });
    capture(db, { scope: "tienda", body: "uno chico" });
    const sync = worker();
    await sync.round();
    expect(sync.status()).toMatchObject({ ready: true, pending: 1 });
    expect(sync.status().last_error).toMatch(/HTTP 413/);
    expect(texts(remoteDb, "chico")).toEqual(["uno chico"]);
  });

  it("sin cambios del otro lado sólo pregunta los totales", async () => {
    memory(remoteDb, "uno");
    const real = httpRemote(url, HEADER);
    const memories = vi.fn(real.memories);
    const sync = worker({ ...real, memories });
    await sync.round();
    clock += 10 * MINUTE;
    await sync.round();
    expect(memories).toHaveBeenCalledOnce();
  });

  it("un episodio enviado no se vuelve a enviar, y conserva su vector con el id nuevo", async () => {
    const real = httpRemote(url, HEADER);
    const send = vi.fn(real.capture);
    const { id } = capture(db, { scope: "tienda", body: "una sola vez" });
    db.prepare(
      "INSERT INTO layer_embeddings (layer, item_id, model, dims, vec, created_at) VALUES ('episode', ?, 'm', 1, x'00', 0)",
    ).run(id);
    // A pull that never runs: only what the push itself remembers can stop the second one.
    const sync = worker({ ...real, capture: send, stats: async () => Promise.reject(new Error("sin red")) });
    await sync.round();
    await sync.round();
    expect(send).toHaveBeenCalledOnce();
    const [remoteId] = ids(remoteDb, "episodes");
    expect(db.prepare("SELECT item_id FROM layer_embeddings").all()).toEqual([{ item_id: remoteId }]);
  });

  it("si el servidor ya lo tenía y bajó antes de poder subirlo, queda uno", async () => {
    const real = httpRemote(url, HEADER);
    let refuse = true;
    const send = async (scope: string, body: string): Promise<string> => {
      if (refuse) throw new RejectedError("todavía no");
      return real.capture(scope, body);
    };
    capture(remoteDb, { scope: "tienda", body: "igual en los dos" });
    capture(db, { scope: "tienda", body: "igual en los dos" });
    const sync = worker({ ...real, capture: send });
    await sync.round();
    expect(ids(db, "episodes")).toHaveLength(2);
    refuse = false;
    await sync.round();
    expect(ids(db, "episodes")).toEqual(ids(remoteDb, "episodes"));
    expect(sync.status().last_error).toBeNull();
  });

  it("trae la importancia de cada memoria y el rasgo del servidor le gana al local del mismo nombre", async () => {
    const id = memory(remoteDb, "importante");
    remoteDb.prepare("UPDATE memories SET salience = 7, use_count = 3 WHERE id = ?").run(id);
    crystallize(remoteDb, { evidence_memory_ids: [id], name: "ordenado", scope: "tienda" });
    crystallize(db, { evidence_memory_ids: [memory(db, "otra")], name: "ordenado", scope: "tienda" });
    const sync = worker();
    await sync.round();
    expect(sync.status().last_error).toBeNull();
    expect(ids(db, "traits")).toEqual(ids(remoteDb, "traits"));
    const row = db.prepare("SELECT salience, use_count FROM memories WHERE id = ?").get(id) as Record<string, number>;
    expect(row.salience).toBeCloseTo(7, 1);
    expect(row.use_count).toBe(3);
  });

  it("busca por significado recién cuando casi todas tienen vector, y lo calcula de a poco", async () => {
    vi.stubEnv("MISMEM_EMBEDDINGS", "auto");
    for (let i = 0; i < 40; i++) memory(remoteDb, `regla ${i}`);
    let left = 40;
    embed.mockImplementation(async () => {
      const pending = left;
      const embedded = Math.min(4, left);
      left -= embedded;
      clock += 2_000; // the CPU of a laptop
      return { pending, embedded, reembedded: 0, failed: 0, layers: { pending: 0, embedded: 0, failed: 0, discarded: 0 } };
    });
    const sync = worker();
    await sync.round();
    // Half a round and no more: 8 steps of 2 s, 32 of the 40 memories.
    expect(left).toBe(8);
    expect(sync.status()).toMatchObject({ ready: true, semantic: false });
    await sync.round();
    expect(sync.status()).toMatchObject({ ready: true, semantic: true });
  });

  it("un texto que el servidor de vectores rechaza por largo no deja a los demás sin vector", async () => {
    // llama-server refuses the whole request when one text does not fit in the model context.
    const embedder = createHttpServer((req, res) => {
      let body = "";
      req.on("data", (chunk) => (body += chunk));
      req.on("end", () => {
        const { input } = JSON.parse(body) as { input: string[] };
        if (input.some((text) => text.length > 2000)) return void res.writeHead(400).end();
        res.end(JSON.stringify({ data: input.map((_, index) => ({ index, embedding: [1, index + 1] })) }));
      });
    });
    await new Promise<void>((done) => embedder.listen(0, "127.0.0.1", done));
    vi.stubEnv("MISMEM_EMBEDDINGS", "auto");
    vi.stubEnv("MISMEM_EMBEDDING_URL", `http://127.0.0.1:${(embedder.address() as AddressInfo).port}`);
    embed.mockImplementation(embedPendingMemories);
    for (let i = 0; i < 6; i++) memory(remoteDb, `${"{}[]".repeat(900)} ${i}`);
    for (let i = 0; i < 6; i++) memory(remoteDb, `regla corta ${i}`);
    const sync = worker();
    await sync.round();
    await close(embedder);
    expect(db.prepare("SELECT COUNT(*) AS n FROM memory_embeddings").get()).toEqual({ n: 12 });
    expect(sync.status().semantic).toBe(true);
  });

  it("sin quien calcule vectores no dice que busca por significado", async () => {
    vi.stubEnv("MISMEM_EMBEDDINGS", "auto");
    memory(remoteDb, "una regla");
    embed.mockImplementation(async () => ({
      pending: 1,
      embedded: 0,
      reembedded: 0,
      failed: 1,
      layers: { pending: 0, embedded: 0, failed: 0, discarded: 0 },
    }));
    const sync = worker();
    await sync.round();
    expect(sync.status()).toMatchObject({ ready: true, semantic: false });
  });

  it("la copia de un servidor no se mezcla con otro", async () => {
    memory(remoteDb, "de la tienda");
    await worker().round();
    const otherDb = openDb(":memory:");
    memory(otherDb, "de otra persona");
    capture(db, { scope: "tienda", body: "privado" });
    const other = await serve(otherDb);
    const sync = worker(httpRemote(`http://127.0.0.1:${(other.address() as AddressInfo).port}`, HEADER));
    clock += 10 * MINUTE;
    await sync.round();
    await close(other);
    expect(sync.status().last_error).toMatch(/otro servidor/);
    expect(texts(db, "tienda")).toEqual(["de la tienda"]);
    expect(texts(otherDb, "privado")).toEqual([]);
  });

  it("lo escrito y consolidado acá antes de subir también llega", async () => {
    memory(db, "ordenado sin red");
    const sync = worker();
    expect(sync.status().pending).toBe(1);
    await sync.round();
    expect(texts(remoteDb, "origen")).toEqual(["origen de ordenado sin red"]);
    expect(sync.status().pending).toBe(0);
  });

  it("un servidor que ignora las páginas no la deja leyendo para siempre", async () => {
    const page = Array.from({ length: 200 }, (_, i) => ({
      id: `m${i}`,
      scope: "s",
      text: `t${i}`,
      created_at: 1,
      details: null,
      salience: 1,
      use_count: 0,
      last_accessed_at: null,
    }));
    let asked = 0;
    const deaf = createHttpServer((_req, res) => {
      if (++asked > 5) return void res.destroy();
      res.end(JSON.stringify({ total: 900, memories: page }));
    });
    await new Promise<void>((done) => deaf.listen(0, "127.0.0.1", done));
    const listing = await httpRemote(`http://127.0.0.1:${(deaf.address() as AddressInfo).port}`, HEADER).memories();
    await close(deaf);
    expect(listing).toMatchObject({ complete: false });
    expect(asked).toBe(2);
  });

  it("una fecha guardada como texto por una versión vieja no frena la copia", async () => {
    const id = memory(remoteDb, "de otra época");
    remoteDb.prepare("UPDATE memories SET created_at = '2026-05-01T10:00:00.000Z' WHERE id = ?").run(id);
    remoteDb.exec("INSERT INTO episodes (id, scope, body, created_at) VALUES ('viejo', 's', 'apunte viejo', '2026-05-01T10:00:00.000Z')");
    memory(remoteDb, "de ahora");
    const sync = worker();
    await sync.round();
    expect(sync.status()).toMatchObject({ ready: true, last_error: null });
    expect(ids(db, "memories")).toEqual(ids(remoteDb, "memories"));
    const at = Date.UTC(2026, 4, 1, 10);
    expect(db.prepare("SELECT created_at FROM memories WHERE id = ?").get(id)).toEqual({ created_at: at });
    expect(db.prepare("SELECT created_at FROM episodes WHERE id = 'viejo'").get()).toEqual({ created_at: at });
  });

  it("una fila que no se entiende se salta y se avisa: no deja afuera a las demás ni borra la que ya estaba", async () => {
    const odd = memory(remoteDb, "la rara");
    memory(remoteDb, "la buena");
    const sync = worker();
    await sync.round();
    remoteDb.prepare("UPDATE memories SET created_at = 'ayer' WHERE id = ?").run(odd);
    memory(remoteDb, "la nueva");
    clock += 10 * MINUTE;
    await sync.round();
    expect(texts(db, "nueva")).toEqual(["la nueva"]);
    expect(ids(db, "memories")).toHaveLength(3);
    expect(sync.status()).toMatchObject({ ready: true, last_error: "1 filas del servidor no se pudieron leer" });
  });

  it("con la clave equivocada lo dice y no toca nada", async () => {
    const sync = worker(httpRemote(url, "Basic mala"));
    await sync.round();
    expect(sync.status()).toMatchObject({ ready: false, last_error: "HTTP 401" });
  });
});

describe("remoteBase", () => {
  it("acepta la URL del MCP o la del sitio", () => {
    expect(remoteBase("https://mem.example/mcp")).toBe("https://mem.example");
    expect(remoteBase("https://mem.example/")).toBe("https://mem.example");
    expect(remoteBase("http://127.0.0.1:3200/mcp")).toBe("http://127.0.0.1:3200");
  });

  it("no manda la clave sin cifrar a otra máquina", () => {
    expect(() => remoteBase("http://mem.example/mcp")).toThrow(/https/);
  });
});
