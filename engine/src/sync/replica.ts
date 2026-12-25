// What a pull or a push changes in the local database. `sync_rows` remembers which rows the
// server knows: an episode missing there was written here and still has to be sent, and a row
// that is there but no longer in the server's list was deleted or consolidated over there.
import type { Database as DB } from "better-sqlite3";
import { contentHash } from "../domain/hash.js";
import type { Listing, RemoteEpisode, RemoteMemory, RemoteTrait } from "./remote.js";

type SyncLayer = "episode" | "memory" | "trait";

const TABLES: Record<SyncLayer, string> = { episode: "episodes", memory: "memories", trait: "traits" };

/** Below this many rows, losing most of them is an ordinary cleanup and not another server. */
const SMALL_REPLICA = 20;

export interface OutgoingEpisode {
  id: string;
  scope: string;
  body: string;
}

const UNSENT =
  "consolidated_into IS NULL AND NOT EXISTS (SELECT 1 FROM sync_rows s WHERE s.layer = 'episode' AND s.id = episodes.id)";

export function unsentEpisodes(db: DB, limit: number): OutgoingEpisode[] {
  return db
    .prepare(`SELECT id, scope, body FROM episodes WHERE ${UNSENT} ORDER BY created_at, rowid LIMIT ?`)
    .all(limit) as OutgoingEpisode[];
}

export function countUnsent(db: DB): number {
  return (db.prepare(`SELECT COUNT(*) AS n FROM episodes WHERE ${UNSENT}`).get() as { n: number }).n;
}

export function countMemories(db: DB): number {
  return (db.prepare("SELECT COUNT(*) AS n FROM memories").get() as { n: number }).n;
}

function remember(db: DB, layer: SyncLayer, id: string): void {
  db.prepare("INSERT OR IGNORE INTO sync_rows (layer, id) VALUES (?, ?)").run(layer, id);
}

/** The episode takes the id the server gave it, so the next pull recognizes it as the same one. */
export function markSent(db: DB, localId: string, remoteId: string): void {
  db.transaction(() => {
    if (localId !== remoteId) {
      const known = db.prepare("SELECT 1 FROM episodes WHERE id = ?").get(remoteId) !== undefined;
      if (known) {
        db.prepare("DELETE FROM episodes WHERE id = ?").run(localId);
      } else {
        db.prepare("UPDATE episodes SET id = ? WHERE id = ?").run(remoteId, localId);
        db.prepare("UPDATE layer_embeddings SET item_id = ? WHERE layer = 'episode' AND item_id = ?").run(
          remoteId,
          localId,
        );
      }
    }
    remember(db, "episode", remoteId);
  })();
}

/** Rows the server had and no longer lists. */
function removeMissing(db: DB, layer: SyncLayer, present: ReadonlySet<string>): void {
  const known = db.prepare("SELECT id FROM sync_rows WHERE layer = ?").all(layer) as Array<{ id: string }>;
  const gone = known.filter(({ id }) => !present.has(id));
  // Memories only accumulate. Losing most of them at once means a server that was restored empty
  // or a different one, and this copy may be the only one left: keep it and say so.
  if (layer === "memory" && gone.length > SMALL_REPLICA && gone.length > known.length / 2) {
    throw new Error(
      `el servidor ya no tiene ${gone.length} de las ${known.length} memorias de esta copia: no se borra nada`,
    );
  }
  const drop = db.prepare(`DELETE FROM ${TABLES[layer]} WHERE id = ?`);
  const forget = db.prepare("DELETE FROM sync_rows WHERE layer = ? AND id = ?");
  for (const { id } of gone) {
    drop.run(id);
    forget.run(layer, id);
  }
}

function applyListing<T extends { id: string }>(
  db: DB,
  layer: SyncLayer,
  { rows, complete }: Listing<T>,
  save: (row: T) => void,
): void {
  db.transaction(() => {
    // Without the whole list there is no telling what is missing from it.
    if (complete) removeMissing(db, layer, new Set(rows.map((row) => row.id)));
    for (const row of rows) {
      save(row);
      remember(db, layer, row.id);
    }
  })();
}

export function applyMemories(db: DB, listing: Listing<RemoteMemory>, at: number): void {
  const insert = db.prepare(
    `INSERT INTO memories (id, scope, gist, details, source_episode_ids, salience, created_at)
     VALUES (@id, @scope, @text, @details, '[]', @salience, @created_at)
     ON CONFLICT(id) DO NOTHING`,
  );
  // Apart from the counters: an UPDATE that names the text reindexes it even if it is the same.
  const rewrite = db.prepare(
    `UPDATE memories SET scope = @scope, gist = @text, details = @details
     WHERE id = @id AND (scope <> @scope OR gist <> @text OR details IS NOT @details)`,
  );
  // The server sends the salience already decayed to now, so the local decay starts from here.
  const measure = db.prepare(
    `UPDATE memories SET salience = @salience, salience_updated_at = @at, use_count = @use_count,
            last_accessed_at = @last_accessed_at WHERE id = @id`,
  );
  applyListing(db, "memory", listing, (row) => {
    const values = { ...row, at };
    insert.run(values);
    rewrite.run(values);
    measure.run(values);
  });
}

export function applyTraits(db: DB, listing: Listing<RemoteTrait>): void {
  // The name is unique per scope: the server's row wins over one crystallized here.
  const yieldName = db.prepare("DELETE FROM traits WHERE scope = @scope AND name = @text AND id <> @id");
  const upsert = db.prepare(
    `INSERT INTO traits (id, scope, name, evidence_memory_ids, strength, polarity, created_at, updated_at)
     VALUES (@id, @scope, @text, '[]', @strength, @polarity, @created_at, @updated_at)
     ON CONFLICT(id) DO UPDATE SET scope = excluded.scope, name = excluded.name, strength = excluded.strength,
       polarity = excluded.polarity, updated_at = excluded.updated_at`,
  );
  applyListing(db, "trait", listing, (row) => {
    yieldName.run(row);
    upsert.run(row);
  });
}

export function applyEpisodes(db: DB, listing: Listing<RemoteEpisode>): void {
  const insert = db.prepare(
    `INSERT INTO episodes (id, scope, body, created_at, content_hash)
     VALUES (@id, @scope, @text, @created_at, @hash) ON CONFLICT(id) DO NOTHING`,
  );
  applyListing(db, "episode", listing, (row) => {
    insert.run({ ...row, hash: contentHash(row.text) });
  });
}
