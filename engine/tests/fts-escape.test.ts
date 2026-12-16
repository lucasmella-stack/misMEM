import { beforeEach, describe, expect, it } from "vitest";
import type { Database as DB } from "better-sqlite3";
import { openDb } from "../src/store/db.js";
import { capture } from "../src/memory/capture.js";
import { consolidate } from "../src/memory/consolidate.js";
import { recall } from "../src/recall/recall.js";
import { escapeFts } from "../src/recall/fts.js";

let db: DB;

beforeEach(() => {
  db = openDb(":memory:");
});

function memory(gist: string): string {
  const episode = capture(db, { scope: "test", body: `origen ${gist}` });
  return consolidate(db, { scope: "test", gist, source_episode_ids: [episode.id] }).memory_id;
}

const buscar = (query: string) => recall(db, { query, scope: "test", reinforce: false }).hits;

describe("escapeFts", () => {
  it("entrecomilla cada término y deja fuera lo que la tokenización descarta", () => {
    expect(escapeFts('alfajor "de maicena"')).toBe('"alfajor" "maicena"');
    expect(escapeFts('comillas ""dobles""')).toBe('"comillas" "dobles"');
    expect(escapeFts("")).toBe('""');
    expect(escapeFts("¿? -- ***")).toBe('""');
  });
});

describe("una consulta con sintaxis de FTS5 no rompe la búsqueda", () => {
  // Measured against FTS5: none of these reaches it as syntax. The tokenizer splits on every
  // non-alphanumeric character, so no bracket or quote survives, and AND, OR and NOT are
  // dropped for being short. These pin that invariant, which nothing else writes down.
  it.each([
    ['una comilla suelta', 'alfajor "'],
    ["un asterisco", "alfajor *"],
    ["el operador OR", "alfajor OR panqueque"],
    ["NEAR con paréntesis", "NEAR(alfajor panqueque)"],
    ["un paréntesis sin cerrar", "(alfajor"],
    ["sólo puntuación", "¿? -- ***"],
  ])("%s", (_caso, query) => {
    expect(() => buscar(query)).not.toThrow();
  });

  it("una comilla del usuario no impide encontrar la memoria", () => {
    const esperada = memory("alfajor de maicena");
    expect(buscar('alfajor "').map((h) => h.id)).toContain(esperada);
  });

  it("dos cosas en una consulta exigen las dos, no una u otra", () => {
    // Each term is quoted and FTS5 joins them with an implicit AND. Written as OR a person
    // means either, and the strict query still asks for both: the rescue is what answers then.
    memory("alfajor de maicena");
    expect(buscar("alfajor OR panqueque")).toEqual([]);
  });

  it("NEAR es el único operador que sobrevive, y entra como palabra", () => {
    // Three letters or more and alphanumeric, so the tokenizer keeps it; quoting is what stops
    // FTS5 from reading it as its proximity operator.
    expect(escapeFts("alfajor NEAR maicena")).toBe('"alfajor" "NEAR" "maicena"');
  });
});
