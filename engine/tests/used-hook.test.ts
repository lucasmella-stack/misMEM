import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { wallClock } from "./support/wall-clock.js";

const ENGINE = fileURLToPath(new URL("..", import.meta.url));
// Spawns the CLI through tsx, so it pays a TypeScript transform: the same scaling as the
// other tests that launch a process.
const SPAWN_MS = wallClock(60_000);
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "mismem-used-hook-"));
});

afterEach(() => rmSync(dir, { recursive: true, force: true }));

const MEMORY = { layer: "memory", id: "m1", text: "el deploy usa docker compose en el servidor" };
const REPLY = "el deploy usa docker compose, como ya estaba guardado";

const user = (text: string) => ({ type: "user", message: { content: [{ type: "text", text }] } });
const assistant = (text: string) => ({
  type: "assistant",
  message: { content: [{ type: "text", text }] },
});
const toolResult = () => ({
  type: "user",
  message: {
    content: [
      {
        type: "tool_result",
        tool_use_id: "t1",
        content: [{ type: "text", text: JSON.stringify({ hits: [MEMORY] }) }],
      },
    ],
  },
});
const reinforceCall = () => ({
  type: "assistant",
  message: { content: [{ type: "tool_use", id: "u1", name: "mcp__mismem__reinforce", input: {} }] },
});

/** Runs the hook in dry-run: the contract is what it reports, and it touches no database. */
function run(lines: unknown[]) {
  const path = join(dir, "transcript.jsonl");
  writeFileSync(path, lines.map((l) => JSON.stringify(l)).join("\n"));
  const result = spawnSync(
    process.execPath,
    ["--import", "tsx", join(ENGINE, "src", "used-cli.ts"), "--transcript", path, "--dry-run"],
    { cwd: ENGINE, env: { ...process.env, MISMEM_DB: join(dir, "mem.db") }, encoding: "utf8", timeout: SPAWN_MS },
  );
  return JSON.parse(result.stdout || "{}") as Record<string, unknown>;
}

describe("mismem-used y el refuerzo del modelo", () => {
  it(
    "refuerza lo que la respuesta usó cuando el modelo no reforzó",
    () => {
      const out = run([user("cómo era el deploy"), toolResult(), assistant(REPLY)]);
      expect(out.memory_ids).toEqual(["m1"]);
    },
    SPAWN_MS,
  );

  it(
    "se aparta si el modelo ya reforzó en el mismo turno, porque contaría el turno dos veces",
    () => {
      const out = run([user("cómo era el deploy"), toolResult(), assistant(REPLY), reinforceCall()]);
      expect(out.deferred).toBe(true);
      expect(out.memory_ids).toBeUndefined();
    },
    SPAWN_MS,
  );
});
