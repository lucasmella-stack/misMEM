import { beforeEach, describe, expect, it } from "vitest";
import type { Database as DB } from "better-sqlite3";
import { openDb } from "../src/store/db.js";
import { capture } from "../src/memory/capture.js";
import { consolidate } from "../src/memory/consolidate.js";
import { recall } from "../src/recall/recall.js";

let db: DB;

beforeEach(() => {
  db = openDb(":memory:");
});

function memory(gist: string, details: string): string {
  const episode = capture(db, { scope: "test", body: `origen ${gist} ${details}` });
  return consolidate(db, {
    scope: "test",
    gist,
    details,
    source_episode_ids: [episode.id],
  }).memory_id;
}

/** A pending episode with its date forced: `capture` takes no clock. */
function episode(body: string, daysAgo: number): string {
  const { id } = capture(db, { scope: "test", body });
  db.prepare("UPDATE episodes SET created_at = ? WHERE id = ?").run(
    Date.now() - daysAgo * 86_400_000,
    id,
  );
  return id;
}

const ids = (query: string): string[] =>
  recall(db, { query, scope: "test", reinforce: false }).hits.map((h) => h.id);

describe("el gist pesa más que los details", () => {
  it("gana la memoria que lo dice en el resumen, no la que lo entierra en el detalle", () => {
    // Both carry exactly the same tokens with the columns swapped, so the column weight is
    // the only thing that can order them: not document length, not salience.
    const enGist = memory("copias de seguridad nocturnas", "nota sobre el equipo");
    const enDetails = memory("nota sobre el equipo", "copias de seguridad nocturnas");
    const out = ids("copias de seguridad nocturnas");
    expect(out).toContain(enGist);
    expect(out).toContain(enDetails);
    expect(out[0]).toBe(enGist);
  });
});

describe("los episodios salen por fecha", () => {
  it("el episodio más nuevo gana al más pertinente", () => {
    // Relevance ordering here was measured on the real bank and only added noise: it left
    // every group's hits untouched and raised the memories returned for off-topic questions
    // from 30 to 41. A pending episode is a note waiting to be consolidated, so the newest
    // is the one worth surfacing. The numbers are in docs/recall.md.
    const viejoYPertinente = episode("el deploy usa docker", 30);
    const nuevoYLargo = episode(
      "una nota larga que menciona docker entre muchas otras palabras de relleno que alargan este documento bastante más que el otro",
      1,
    );
    const out = ids("docker");
    expect(out).toContain(viejoYPertinente);
    expect(out).toContain(nuevoYLargo);
    expect(out[0]).toBe(nuevoYLargo);
  });
});
