// Keeps a local database and a server in step while this process lives: sends what was written
// here, then brings what changed there. Being offline is a normal state, not a failure: recall
// and capture keep working on the local copy and the next round tries again.
import type { Database as DB } from "better-sqlite3";
import { embedTexts, loadEmbeddingConfig, type EmbedFn, type EmbeddingConfig } from "../embeddings/provider.js";
import { embedPendingMemories } from "../embeddings/store.js";
import { readMeta, writeMeta } from "../store/meta.js";
import { type Listing, RejectedError, type Remote, type RemoteStats } from "./remote.js";
import {
  applyEpisodes,
  applyMemories,
  applyTraits,
  countMemories,
  countUnsent,
  markSent,
  unsentEpisodes,
} from "./replica.js";

const ROUND_MS = 30_000;
const PULL_EVERY_MS = 5 * 60_000;
/**
 * An edited text, or one row more and one less, does not move the counts: everything is read
 * again now and then. Reading it all every time would cost megabytes on a phone connection.
 */
const FULL_EVERY_MS = 6 * 3_600_000;
const PUSH_BATCH = 100;
/**
 * The first copy arrives without vectors and a laptop CPU needs about half a second for each, so
 * a batch of the usual size never fits in the usual timeout. A few rows at a time, for half of
 * each round, get there without taking the machine over.
 */
const EMBED_ROWS = 4;
const EMBED_TIMEOUT_MS = 60_000;
const EMBED_BUDGET_MS = ROUND_MS / 2;
/** Fits in the context of EmbeddingGemma (2048 tokens) even as dense text such as JSON. */
const SHORT_CHARS = 1500;
/** Up to one memory in twenty without a vector is the ordinary lag of a night of consolidation. */
const SEMANTIC_LAG = 0.05;

const PULLED_AT = "sync:pulled_at";
const FULL_AT = "sync:full_at";
const ORIGIN = "sync:origin";

/**
 * One text past the model context makes the embedder refuse its whole batch, and the same rows
 * would come first forever. That text goes alone and, if needed, only its beginning does.
 */
async function embedOrShorten(texts: string[], cfg: EmbeddingConfig): ReturnType<EmbedFn> {
  const together = await embedTexts(texts, cfg);
  if (together) return together;
  const vectors: Array<Float32Array | null> = [];
  for (const text of texts) {
    const alone = (await embedTexts([text], cfg)) ?? (await embedTexts([text.slice(0, SHORT_CHARS)], cfg));
    // Not even a short one: it is the embedder that is missing, not a text that is too long.
    if (!alone) return null;
    vectors.push(alone[0] ?? null);
  }
  return vectors;
}

export interface SyncStatus {
  enabled: boolean;
  /** The first copy finished: before that, an empty recall does not mean there is nothing. */
  ready: boolean;
  /** The copy can also search by meaning; until then the server answers better, if it is there. */
  semantic: boolean;
  pulled_at: number | null;
  /** Episodes written here that the server does not have yet. */
  pending: number;
  last_error: string | null;
}

/** What tells one state of each layer from the next without reading its rows. */
function signatures({ counts, last }: RemoteStats): Record<"memory" | "trait" | "episode", string> {
  return {
    memory: `${counts.memories}/${counts.consolidated}`,
    trait: String(counts.traits),
    episode: `${counts.episodes}/${counts.consolidated}/${last?.id ?? ""}`,
  };
}

export class SyncWorker {
  private timer: NodeJS.Timeout | undefined;
  private running = false;
  private stopped = false;
  private lastError: string | null = null;
  private semantic = false;
  /** Rows of the last reading of each layer that this version could not understand. */
  private readonly unreadable = new Map<string, number>();

  constructor(
    private readonly db: DB,
    private readonly remote: Remote,
    private readonly now: () => number = Date.now,
    private readonly embed: typeof embedPendingMemories = embedPendingMemories,
  ) {}

  start(): void {
    const round = async (): Promise<void> => {
      await this.round();
      if (this.stopped) return;
      this.timer = setTimeout(() => void round(), ROUND_MS);
      this.timer.unref();
    };
    void round();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
  }

  status(): SyncStatus {
    const pulledAt = this.time(PULLED_AT);
    return {
      enabled: true,
      ready: pulledAt > 0,
      semantic: pulledAt > 0 && this.semantic,
      pulled_at: pulledAt || null,
      pending: countUnsent(this.db),
      last_error: this.lastError,
    };
  }

  /** One round. Never throws: what went wrong is left in `last_error` for whoever asks. */
  async round(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      this.checkOrigin();
      const refused = await this.push();
      if (this.now() - this.time(PULLED_AT) >= PULL_EVERY_MS) await this.pull();
      this.lastError = refused ?? this.unreadableNotice();
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
    }
    try {
      await this.embedBacklog();
    } catch (err) {
      console.error(`[mismem-sync] no se pudieron calcular vectores: ${(err as Error).message}`);
    } finally {
      this.running = false;
    }
  }

  private time(key: string): number {
    return Number(readMeta(this.db, key) ?? 0) || 0;
  }

  /** Following another server with the same file would mix two memories, one way and the other. */
  private checkOrigin(): void {
    const origin = readMeta(this.db, ORIGIN);
    if (origin === undefined) writeMeta(this.db, ORIGIN, this.remote.origin);
    else if (origin !== this.remote.origin) {
      throw new Error(`esta copia es de otro servidor (${origin}): para seguir a uno nuevo, usar otra MISMEM_DB`);
    }
  }

  /** One refused episode must not hold back the ones behind it; the reason is returned. */
  private async push(): Promise<string | null> {
    let refused: string | null = null;
    for (const episode of unsentEpisodes(this.db, PUSH_BATCH)) {
      if (this.stopped) break;
      try {
        const remoteId = await this.remote.capture(episode.scope, episode.body);
        if (!this.stopped) markSent(this.db, episode.id, remoteId);
      } catch (err) {
        if (!(err instanceof RejectedError)) throw err;
        refused = `el servidor rechazó un episodio: ${err.message}`;
      }
    }
    return refused;
  }

  private async pull(): Promise<void> {
    const at = this.now();
    const full = at - this.time(FULL_AT) >= FULL_EVERY_MS;
    const signature = signatures(await this.remote.stats());
    let complete = true;

    // Memories first: they are the layer that can tell this is not the server the copy came from.
    const layers = [
      ["memory", async () => this.apply("memory", await this.remote.memories(), (l) => applyMemories(this.db, l, at))],
      ["trait", async () => this.apply("trait", await this.remote.traits(), (l) => applyTraits(this.db, l))],
      ["episode", async () => this.apply("episode", await this.remote.episodes(), (l) => applyEpisodes(this.db, l))],
    ] as const;
    for (const [layer, refresh] of layers) {
      const key = `sync:${layer}`;
      if (!full && readMeta(this.db, key) === signature[layer]) continue;
      const whole = await refresh();
      if (this.stopped) return;
      // A partial list leaves the old signature, so the next pull reads this layer again.
      if (whole) writeMeta(this.db, key, signature[layer]);
      complete &&= whole;
    }
    // A first copy with holes is not a copy yet.
    if (!complete && this.time(PULLED_AT) === 0) return;
    writeMeta(this.db, PULLED_AT, String(at));
    if (full && complete) writeMeta(this.db, FULL_AT, String(at));
  }

  private apply<T>(layer: string, listing: Listing<T>, write: (listing: Listing<T>) => void): boolean {
    if (!this.stopped) write(listing);
    this.unreadable.set(layer, listing.present.size - listing.rows.length);
    return listing.complete;
  }

  private unreadableNotice(): string | null {
    const count = [...this.unreadable.values()].reduce((sum, n) => sum + n, 0);
    return count > 0 ? `${count} filas del servidor no se pudieron leer` : null;
  }

  private async embedBacklog(): Promise<void> {
    const cfg = { ...loadEmbeddingConfig(), timeoutMs: EMBED_TIMEOUT_MS };
    const until = this.now() + EMBED_BUDGET_MS;
    const opts = { maxRows: EMBED_ROWS, embedFn: (texts: string[]) => embedOrShorten(texts, cfg) };
    do {
      const { pending, embedded, layers } = await this.embed(this.db, opts);
      if (this.stopped) return;
      this.semantic = cfg.enabled && pending - embedded <= countMemories(this.db) * SEMANTIC_LAG;
      if (embedded + layers.embedded === 0) return;
    } while (this.now() < until);
  }
}
