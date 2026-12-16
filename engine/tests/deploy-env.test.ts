import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// AGENTS.md makes the DEPLOY.md table the single list of environment variables, and nothing compared
// it with the code: two hook defaults drifted for releases without anybody noticing.

function read(relativeToTests: string): string {
  return readFileSync(new URL(relativeToTests, import.meta.url), "utf8");
}

const DEPLOY = read("../../DEPLOY.md");

function documentedDefault(name: string): string | undefined {
  const row = new RegExp(`^\\| \`${name}\`\\s*\\|\\s*\`([^\`]+)\``, "m").exec(DEPLOY);
  return row?.[1];
}

function constantIn(file: string, name: string): string | undefined {
  return new RegExp(`${name}\\s*=\\s*([0-9.]+)`).exec(read(file))?.[1];
}

describe("la tabla de variables de DEPLOY.md", () => {
  const casos = [
    { env: "MISMEM_HOOK_MAX_MEMORIES", file: "../src/hooks/inject.ts", constante: "DEFAULT_MAX_MEMORIES" },
    { env: "MISMEM_HOOK_MIN_SHARED", file: "../src/hooks/usage.ts", constante: "DEFAULT_MIN_SHARED" },
    { env: "MISMEM_HOOK_MAX_CHARS", file: "../src/hooks/inject.ts", constante: "DEFAULT_MAX_CHARS" },
    { env: "MISMEM_HOOK_MIN_PROMPT_TERMS", file: "../src/hooks/inject.ts", constante: "DEFAULT_MIN_PROMPT_TERMS" },
    { env: "MISMEM_HOOK_MIN_OVERLAP", file: "../src/hooks/usage.ts", constante: "DEFAULT_MIN_OVERLAP" },
  ];

  for (const { env, file, constante } of casos) {
    it(`dice el mismo default que ${constante} para ${env}`, () => {
      const enElCodigo = constantIn(file, constante);
      expect(enElCodigo, `no se encontró ${constante} en ${file}`).toBeDefined();
      expect(documentedDefault(env), `la tabla de DEPLOY.md y el código no coinciden en ${env}`).toBe(enElCodigo);
    });
  }

  it("documenta toda MISMEM_INSTALL_* que lea el instalador", () => {
    const script = read("../../scripts/install.sh");
    const leidas = [...script.matchAll(/\$\{(MISMEM_INSTALL_[A-Z_]+)[:-]/g)].map((m) => m[1]);
    const sinDocumentar = [...new Set(leidas)].filter((name) => !DEPLOY.includes(`\`${name}\``));
    expect(sinDocumentar).toEqual([]);
  });
});
