// Owns `crystallize`: upsert a trait by (scope, name) and add the new evidence to its strength.
import type { Database as DB } from "better-sqlite3";
import { ulid } from "ulid";
import { CrystallizeInput } from "../schema.js";

/** Rejected evidence is the caller's mistake, so the viewer answers 400 instead of 500. */
export class EvidenceError extends Error {
  readonly status = 400;
}

export function crystallize(
  db: DB,
  raw: unknown,
): { trait_id: string; created: boolean; strength: number } {
  const input = CrystallizeInput.parse(raw);
  const ids = checkedEvidence(db, input.scope, input.evidence_memory_ids);
  const ts = Date.now();
  const evidenceJson = JSON.stringify(ids);

  const existing = db
    .prepare("SELECT id, strength FROM traits WHERE scope = ? AND name = ?")
    .get(input.scope, input.name) as
    | { id: string; strength: number }
    | undefined;

  if (existing) {
    const newStrength = existing.strength + ids.length;
    db.prepare(
      `UPDATE traits
       SET strength = ?, evidence_memory_ids = ?, polarity = ?, updated_at = ?
       WHERE id = ?`,
    ).run(newStrength, evidenceJson, input.polarity, ts, existing.id);
    return { trait_id: existing.id, created: false, strength: newStrength };
  }

  const id = ulid();
  db.prepare(
    `INSERT INTO traits (id, scope, name, evidence_memory_ids, strength, polarity, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    id,
    input.scope,
    input.name,
    evidenceJson,
    ids.length,
    input.polarity,
    ts,
    ts,
  );
  return {
    trait_id: id,
    created: true,
    strength: ids.length,
  };
}

// A trait is evidence that something repeats, so the same memory twice is one piece of evidence,
// not two: deduping here keeps the strength honest on both the MCP and the viewer paths.
function checkedEvidence(db: DB, scope: string, raw: readonly string[]): string[] {
  const ids = [...new Set(raw)];
  const found = db
    .prepare("SELECT id, scope FROM memories WHERE id IN (SELECT value FROM json_each(?))")
    .all(JSON.stringify(ids)) as Array<{ id: string; scope: string }>;
  const missing = ids.filter((id) => !found.some((m) => m.id === id));
  if (missing.length > 0) throw new EvidenceError(`memorias que no existen: ${missing.join(", ")}`);
  const foreign = found.filter((m) => m.scope !== scope).map((m) => m.id);
  if (foreign.length > 0) throw new EvidenceError(`memorias de otro ámbito: ${foreign.join(", ")}`);
  return ids;
}
