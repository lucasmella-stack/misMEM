import { describe, it, expect, beforeEach } from "vitest";
import type { Database as DB } from "better-sqlite3";
import { openDb } from "../src/store/db.js";
import { capture } from "../src/memory/capture.js";
import { consolidate } from "../src/memory/consolidate.js";
import { crystallize } from "../src/memory/crystallize.js";
import { reinforce } from "../src/memory/reinforce.js";
import { viewerStats, statsSummary, ingestStats } from "../src/queries/stats.js";
import { recentRows } from "../src/queries/recent.js";
import { scopeCounts } from "../src/queries/scopes.js";
import { listMemories, memoryDetail } from "../src/queries/memories.js";
import { traitDetail } from "../src/queries/traits.js";
import { graphData } from "../src/queries/graph.js";
import { forgetImpact } from "../src/queries/forget-impact.js";

let db: DB;
beforeEach(() => {
  db = openDb(":memory:");
});

function memoryFrom(scope: string, gist: string, bodies: string[]): { memoryId: string; episodeIds: string[] } {
  const episodeIds = bodies.map((body) => capture(db, { scope, body }).id);
  const { memory_id } = consolidate(db, { scope, gist, source_episode_ids: episodeIds });
  return { memoryId: memory_id, episodeIds };
}

describe("queries/stats", () => {
  it("viewerStats cuenta cada capa y conserva el episodio más nuevo", () => {
    expect(viewerStats(db)).toEqual({
      counts: { episodes: 0, memories: 0, traits: 0, consolidated: 0 },
      topScopes: [],
      last: null,
    });

    capture(db, { scope: "a", body: "uno" });
    capture(db, { scope: "a", body: "dos" });
    capture(db, { scope: "b", body: "tres" });
    const done = capture(db, { scope: "b", body: "hecho" });
    consolidate(db, { scope: "b", gist: "memoria", source_episode_ids: [done.id] });

    const stats = viewerStats(db);
    expect(stats.counts).toEqual({ episodes: 4, memories: 1, traits: 0, consolidated: 1 });
    expect(stats.topScopes[0]).toEqual({ scope: "a", n: 2 });
    expect(stats.last).toMatchObject({ scope: "b" });
  });

  it("statsSummary conserva la forma del CLI, filtra por prefijo de ámbito e informa del rango", () => {
    capture(db, { scope: "engram/uno", body: "uno" });
    capture(db, { scope: "engram/dos", body: "dos" });
    capture(db, { scope: "otro", body: "tres" });

    const all = statsSummary(db, undefined);
    expect(all).toMatchObject({
      episodes_total: 3,
      episodes_unconsolidated: 3,
      memories_total: 0,
      traits_total: 0,
    });
    expect(all.scopes.map((s) => s.count).sort()).toEqual([1, 1, 1]);
    expect(all.oldest_episode_ts).not.toBeNull();
    expect(all.oldest_episode_ts! <= all.newest_episode_ts!).toBe(true);

    const filtered = statsSummary(db, "engram/");
    expect(filtered.episodes_total).toBe(2);
    expect(filtered.scopes.map((s) => s.scope).sort()).toEqual(["engram/dos", "engram/uno"]);
  });

  it("ingestStats cuenta las capas que imprime el CLI de ingesta", () => {
    const { memoryId } = memoryFrom("a", "memoria", ["e1"]);
    crystallize(db, { scope: "a", name: "rasgo", evidence_memory_ids: [memoryId] });

    const stats = ingestStats(db);
    expect(stats).toMatchObject({ episodes: 1, memories: 1, traits: 1 });
    expect(stats.top_scopes).toEqual([{ scope: "a", n: 1 }]);
  });
});

describe("queries/recent", () => {
  it("devuelve las filas de cada capa con la forma que imprime el visor", () => {
    const episode = capture(db, { scope: "a", body: "un episodio" });
    const { memory_id: memoryId } = consolidate(db, { scope: "a", gist: "una memoria", source_episode_ids: [episode.id] });
    const trait = crystallize(db, { scope: "a", name: "un rasgo", evidence_memory_ids: [memoryId] });

    expect(recentRows(db, "episode", null, 10)).toMatchObject([
      { id: episode.id, scope: "a", text: "un episodio", consolidated_into: memoryId },
    ]);
    expect(recentRows(db, "memory", "a", 10)).toMatchObject([
      { id: memoryId, scope: "a", text: "una memoria" },
    ]);
    expect(recentRows(db, "trait", "a", 10)).toMatchObject([
      { id: trait.trait_id, scope: "a", text: "un rasgo", strength: 1 },
    ]);
    expect(recentRows(db, "episode", "otro", 10)).toEqual([]);
  });
});

describe("queries/scopes", () => {
  it("cuenta por capa y ámbito, dejando el ruido fuera de las memorias", () => {
    memoryFrom("a", "una", ["e1", "e2"]);
    memoryFrom("a", "[noise] ruido", ["e3"]);
    capture(db, { scope: "b", body: "pendiente" });

    expect(scopeCounts(db)).toEqual([
      { scope: "a", episodes_pending: 0, episodes_consolidated: 3, memories: 1, traits: 0 },
      { scope: "b", episodes_pending: 1, episodes_consolidated: 0, memories: 0, traits: 0 },
    ]);
  });
});

describe("queries/memories", () => {
  it("lista las memorias con su cadena de origen y esconde el ruido salvo que se pida", () => {
    const { memoryId, episodeIds } = memoryFrom("a", "con fuentes", ["e1", "e2"]);
    memoryFrom("a", "[pareto:l0] filtrada", ["e3"]);
    db.prepare("DELETE FROM episodes WHERE id = ?").run(episodeIds[0]);
    crystallize(db, { scope: "a", name: "rasgo", evidence_memory_ids: [memoryId] });

    const list = listMemories(db, { scope: null, withNoise: false, limit: 50, offset: 0, at: Date.now() });
    expect(list.total).toBe(1);
    expect(list.memories[0]).toMatchObject({
      id: memoryId,
      text: "con fuentes",
      sources: 2,
      episodes_left: 1,
      traits: 1,
      noise: false,
    });

    expect(listMemories(db, { scope: "a", withNoise: true, limit: 1, offset: 1, at: Date.now() }).memories).toHaveLength(1);
  });

  it("devuelve la memoria, sus episodios (marcando los que ya no están) y los rasgos que la citan", () => {
    const { memoryId, episodeIds } = memoryFrom("a", "la memoria", ["primero", "segundo"]);
    const trait = crystallize(db, { scope: "a", name: "el rasgo", evidence_memory_ids: [memoryId] });
    db.prepare("DELETE FROM episodes WHERE id = ?").run(episodeIds[0]);

    const detail = memoryDetail(db, memoryId, Date.now());
    expect(detail?.memory).toMatchObject({ id: memoryId, text: "la memoria" });
    expect(detail?.episodes).toEqual([
      { id: episodeIds[0], missing: true },
      { id: episodeIds[1], scope: "a", text: "segundo", created_at: expect.any(Number), linked_here: true },
    ]);
    expect(detail?.traits.map((t) => t.id)).toEqual([trait.trait_id]);
    expect(memoryDetail(db, "NOPE", Date.now())).toBeNull();
  });

});

describe("queries/traits", () => {
  it("devuelve el rasgo y su evidencia, marcando las memorias que ya no existen", () => {
    const { memoryId } = memoryFrom("a", "evidencia", ["e1"]);
    const { memoryId: borrada } = memoryFrom("a", "la que se olvida", ["e2"]);
    const trait = crystallize(db, { scope: "a", name: "rasgo", evidence_memory_ids: [memoryId, borrada] });
    db.prepare("DELETE FROM memories WHERE id = ?").run(borrada);

    const detail = traitDetail(db, trait.trait_id, Date.now());
    expect(detail?.trait).toMatchObject({ id: trait.trait_id, text: "rasgo", strength: 2 });
    expect(detail?.evidence[0]).toMatchObject({ id: memoryId, text: "evidencia" });
    expect(detail?.evidence[1]).toEqual({ id: borrada, missing: true });
    expect(traitDetail(db, "NOPE", Date.now())).toBeNull();
  });
});

describe("queries/graph", () => {
  const base = {
    scope: null,
    withEpisodes: false,
    withRelated: false,
    withCoUse: false,
  } as const;

  it("dibuja memorias, rasgos y sus aristas de evidencia, y sólo marca una capa cuando se recorta", () => {
    const { memoryId } = memoryFrom("a", "memoria", ["e1"]);
    const trait = crystallize(db, { scope: "a", name: "rasgo", evidence_memory_ids: [memoryId] });

    const graph = graphData(db, { ...base, at: Date.now() });
    expect(graph.nodes.map((n) => [n.id, n.layer])).toEqual([
      [memoryId, "memory"],
      [trait.trait_id, "trait"],
    ]);
    expect(graph.links).toEqual([{ source: memoryId, target: trait.trait_id, kind: "evidence" }]);
    expect(graph.truncated).toEqual({ memories: false, traits: false, episodes: false });
    expect(graph.connectome).toBeUndefined();

    // Exactly the cap is not a truncation.
    expect(graphData(db, { ...base, at: Date.now(), caps: { memories: 1 } }).truncated.memories).toBe(false);
    memoryFrom("a", "otra", ["e2"]);
    expect(graphData(db, { ...base, at: Date.now(), caps: { memories: 1 } }).truncated.memories).toBe(true);
  });

  it("añade la capa de episodios sólo cuando se pide y cuenta su total antes de recortar", () => {
    const { memoryId } = memoryFrom("a", "memoria", ["e1", "e2"]);
    crystallize(db, { scope: "a", name: "rasgo", evidence_memory_ids: [memoryId] });

    const without = graphData(db, { ...base, at: Date.now(), caps: { episodes: 1 } });
    expect(without.nodes.filter((n) => n.layer === "episode")).toHaveLength(0);

    const withEpisodes = graphData(db, { ...base, withEpisodes: true, at: Date.now(), caps: { episodes: 1 } });
    expect(withEpisodes.nodes.filter((n) => n.layer === "episode")).toHaveLength(1);
    expect(withEpisodes.truncated.episodes).toBe(true);
  });

  it("cuenta los pares de toda la base, no sólo los de las memorias dibujadas", () => {
    // The counter of turns is global, so counting pairs only among the drawn memories put two
    // different scopes in the same row: the panel then advises lowering a floor that is not
    // what is hiding them, when what left them out is the cap on how much the canvas draws.
    const a = memoryFrom("a", "la primera", ["e1"]).memoryId;
    const b = memoryFrom("a", "la segunda", ["e2"]).memoryId;
    reinforce(db, { memory_ids: [a, b] });
    reinforce(db, { memory_ids: [a, b] });

    const cortado = graphData(db, { ...base, withCoUse: true, at: Date.now(), caps: { memories: 1 } });
    expect(cortado.connectome?.shown).toBe(0);
    expect(cortado.connectome?.pairs).toBe(1);
    expect(cortado.truncated.memories).toBe(true);
  });
});

describe("queries/forget-impact", () => {
  it("cuenta lo que se llevaría por delante olvidar una memoria o un rasgo", () => {
    const { memoryId } = memoryFrom("a", "memoria", ["e1", "e2"]);
    const t1 = crystallize(db, { scope: "a", name: "uno", evidence_memory_ids: [memoryId] });
    crystallize(db, { scope: "a", name: "dos", evidence_memory_ids: [memoryId] });

    expect(forgetImpact(db, "memory", memoryId)).toEqual({ episodes: 2, traits_citing: 2 });
    expect(forgetImpact(db, "trait", t1.trait_id)).toEqual({ memories_cited: 1 });
  });
});

describe("soporte mínimo del conectoma", () => {
  it("un soporte no finito o fraccionario no llega a la respuesta", () => {
    // `co_use_min_n=1e400` arrives as Infinity, which JSON.stringify turns into null, and the
    // panel then prints a hole where the floor should be.
    const a = memoryFrom("a", "la primera", ["e1"]).memoryId;
    const b = memoryFrom("a", "la segunda", ["e2"]).memoryId;
    reinforce(db, { memory_ids: [a, b] });

    const base = { scope: null, withEpisodes: false, withRelated: false, withCoUse: true, at: Date.now() } as const;
    expect(graphData(db, { ...base, coUseMinN: Number.POSITIVE_INFINITY }).connectome?.min_n).toBe(1);
    expect(graphData(db, { ...base, coUseMinN: Number.NaN }).connectome?.min_n).toBe(1);
    expect(graphData(db, { ...base, coUseMinN: 2.5 }).connectome?.min_n).toBe(2);
  });
});
