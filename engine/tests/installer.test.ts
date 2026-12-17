// Runs scripts/install.sh for real in a sandboxed HOME and against a copy of the repo: nothing
// else exercises its decisions, and a wrong port or a missing package manager only shows up on a
// stranger's machine.

import { execFile } from "node:child_process";
import { createServer, type Server } from "node:http";
import {
  copyFileSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
  chmodSync,
  mkdirSync,
  rmSync,
  symlinkSync,
  statSync,
} from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { wallClock } from "./support/wall-clock.js";

// Each case runs the installer end to end, so it pays corepack and a pnpm install: seven seconds
// here, and MISMEM_TEST_SLOWNESS widens it where that is not enough.
const INSTALL_TIMEOUT_MS = wallClock(60_000);

const run = promisify(execFile);
const REPO = new URL("../../", import.meta.url).pathname;
const INSTALLER = join(REPO, "scripts/install.sh");

interface Sandbox {
  root: string;
  bin: string;
  home: string;
  env: NodeJS.ProcessEnv;
  envFile: string;
  installer: string;
  repo: string;
}

/** Every sandbox made, so afterEach can remove them: 228 of them had piled up in /tmp. */
const roots: string[] = [];

/** A HOME of its own, plus stubs so no real llama-server or systemd service is touched. */
function sandbox(stubLlama = true): Sandbox {
  const root = mkdtempSync(join(tmpdir(), "mismem-install-"));
  const bin = join(root, "bin");
  const home = join(root, "home");
  mkdirSync(bin, { recursive: true });
  mkdirSync(home, { recursive: true });
  if (stubLlama) {
    writeFileSync(join(bin, "llama-server"), "#!/bin/sh\nexit 0\n");
    chmodSync(join(bin, "llama-server"), 0o755);
  }
  // Without a user systemd the installer only prints the command, so no unit is written or started.
  writeFileSync(join(bin, "systemctl"), "#!/bin/sh\nexit 1\n");
  chmodSync(join(bin, "systemctl"), 0o755);
  // install.sh derives its $REPO from its own path and runs pnpm there, so the real checkout gets
  // reinstalled and rebuilt under whoever runs the tests. A copy holding only what it looks at
  // leaves step 1 with nothing to do, and step 2 is what these cases are about.
  const repo = join(root, "repo");
  mkdirSync(join(repo, "scripts"), { recursive: true });
  mkdirSync(join(repo, "engine/dist"), { recursive: true });
  const installer = join(repo, "scripts/install.sh");
  copyFileSync(INSTALLER, installer);
  writeFileSync(join(repo, "engine/package.json"), '{"name":"mismem-engine-de-mentira"}\n');
  writeFileSync(join(repo, "engine/dist/server.js"), "");
  // In a directory of its own behind bin: the case that makes pnpm fail shadows it from bin, and
  // the one that strips pnpm from PATH drops this directory while keeping bin's stubs.
  const pnpmStub = join(root, "pnpm-stub");
  mkdirSync(pnpmStub, { recursive: true });
  writeFileSync(join(pnpmStub, "pnpm"), "#!/bin/sh\nexit 0\n");
  chmodSync(join(pnpmStub, "pnpm"), 0o755);
  const gguf = join(root, "model.gguf");
  writeFileSync(gguf, "");
  roots.push(root);
  return {
    root,
    bin,
    home,
    installer,
    repo,
    envFile: join(home, ".config/mismem/env"),
    env: {
      PATH: `${bin}:${pnpmStub}:${process.env.PATH ?? ""}`,
      HOME: home,
      XDG_CONFIG_HOME: join(home, ".config"),
      XDG_DATA_HOME: join(home, ".local/share"),
      MISMEM_INSTALL_DB: join(home, "mem.db"),
      MISMEM_INSTALL_GEMMA_GGUF: gguf,
    },
  };
}

/** pnpm resolves its store under HOME, and the sandbox moves HOME: without this it reinstalls from zero. */
let storeDir: string | undefined;
async function pnpmStore(): Promise<string> {
  storeDir ??= await run("pnpm", ["store", "path"]).then(
    (r) => r.stdout.trim(),
    () => "",
  );
  return storeDir;
}

async function install(box: Sandbox, args: string[], extra: NodeJS.ProcessEnv = {}) {
  const env: NodeJS.ProcessEnv = {
    ...box.env,
    PNPM_HOME: process.env.PNPM_HOME,
    npm_config_store_dir: await pnpmStore(),
    // Corepack caches pnpm under HOME too: without this every install downloads it again, and one
    // download cut halfway failed the Woodpecker run.
    COREPACK_HOME:
      process.env.COREPACK_HOME ?? join(process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"), "node/corepack"),
    ...extra,
  };
  try {
    return await run("bash", [box.installer, "--yes", "--clients", "none", "--no-timer", ...args], { env });
  } catch (error) {
    const failure = error as { stdout?: string; stderr?: string };
    // execFile's message drops the output, and without it a CI failure says nothing.
    throw Object.assign(new Error(`${failure.stdout ?? ""}\n${failure.stderr ?? ""}`.trim()), failure);
  }
}

const written = (box: Sandbox, name: string): string | undefined =>
  readFileSync(box.envFile, "utf8")
    .split("\n")
    .find((line) => line.startsWith(`${name}=`))
    ?.slice(name.length + 1);

/**
 * The same PATH without the entries that provide pnpm. node has to survive, and node:*-bookworm keeps
 * node and the corepack pnpm shim in the same /usr/local/bin: a directory of its own carries node.
 */
async function withoutPnpm(box: Sandbox, path: string): Promise<string> {
  const nodeOnly = join(box.root, "node-only");
  mkdirSync(nodeOnly, { recursive: true });
  symlinkSync(process.execPath, join(nodeOnly, "node"));
  const kept = [nodeOnly];
  for (const dir of path.split(":").filter(Boolean)) {
    const hasPnpm = await run("test", ["-x", join(dir, "pnpm")]).then(
      () => true,
      () => false,
    );
    if (!hasPnpm) kept.push(dir);
  }
  const out = kept.join(":");
  await run("env", [`PATH=${out}`, "node", "-e", ""]);
  return out;
}

const servers: Server[] = [];

/** Something already holding the port: `health` says whether it looks like an embedding server. */
function occupy(port: number, health: boolean): Promise<void> {
  const server = createServer((req, res) => {
    res.writeHead(health && req.url === "/health" ? 200 : 404).end();
  });
  servers.push(server);
  return new Promise((resolve) => server.listen(port, "127.0.0.1", () => resolve()));
}

afterEach(async () => {
  await Promise.all(servers.splice(0).map((s) => new Promise((done) => s.close(done))));
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("withoutPnpm", () => {
  it("conserva node cuando comparte directorio con pnpm, como en node:*-bookworm", async () => {
    const box = sandbox();
    const shared = join(box.root, "shared");
    mkdirSync(shared);
    for (const name of ["pnpm", "node"]) {
      writeFileSync(join(shared, name), "#!/bin/sh\nexit 0\n");
      chmodSync(join(shared, name), 0o755);
    }
    const path = await withoutPnpm(box, shared);
    expect(path.split(":")).not.toContain(shared);
    const { stdout } = await run("env", [`PATH=${path}`, "node", "-p", "process.version"]);
    expect(stdout.trim()).toBe(process.version);
  });
});

describe("install.sh", () => {
  it(
    "no toca el checkout: ni reinstala sus dependencias ni le recompila dist",
    async () => {
      // The installer runs pnpm inside $REPO/engine (scripts/install.sh:151 and :157). Against the
      // real repo that reinstalls and rebuilds the checkout, and pnpm goes as far as wanting to
      // purge its node_modules: with no TTY it aborts and fails the suite, with one it deletes it.
      // "absent" is a valid state: in CI the tests run before the build, so the checkout has no
      // dist, and staying absent is exactly what this asserts.
      const huella = (ruta: string): string => {
        try {
          const st = statSync(join(REPO, ruta));
          return `${st.mtimeMs}:${st.size}`;
        } catch {
          return "ausente";
        }
      };
      const vigilados = ["engine/dist/server.js", "engine/node_modules/.modules.yaml"];
      const antes = vigilados.map(huella);

      const box = sandbox();
      await install(box, ["--embeddings", "gemma"], { MISMEM_INSTALL_GEMMA_PORT: "18220" });

      expect(vigilados.map(huella)).toEqual(antes);
    },
    INSTALL_TIMEOUT_MS,
  );

  it(
    "da por bueno un servidor MCP que responde mucho",
    async () => {
      const box = sandbox();
      // The check piped the server into `grep -q`, which stops reading on the match: the server then
      // dies of SIGPIPE and pipefail calls the pipeline failed, so a server that answered perfectly
      // was reported as not answering. Anything it writes after serverInfo is enough to trigger it.
      writeFileSync(
        join(box.repo, "engine/dist/server.js"),
        'process.stdout.write(JSON.stringify({ result: { serverInfo: { name: "mismem" } } }) + "\\n");\n' +
          'for (let i = 0; i < 200000; i++) process.stdout.write("relleno " + i + "\\n");\n',
      );

      const { stdout } = await install(box, []);

      expect(stdout).toContain("El servidor MCP responde");
    },
    INSTALL_TIMEOUT_MS,
  );

  it(
    "ve ocupado un puerto aunque el volcado de sockets sea largo",
    async () => {
      const box = sandbox();
      // port_taken piped `ss` into `grep -q`, which exits on the first match and closes the pipe:
      // with a dump that does not fit at once `ss` dies of SIGPIPE and pipefail calls the whole
      // pipeline failed, so a busy port looked free. It happens on a machine with many sockets, and
      // leaves llama-server configured on a port it will not be able to bind.
      writeFileSync(
        join(box.bin, "ss"),
        '#!/bin/sh\necho "LISTEN 0 511 127.0.0.1:18230 0.0.0.0:*"\nseq 1 200000\n',
      );
      chmodSync(join(box.bin, "ss"), 0o755);

      const { stdout } = await install(box, ["--embeddings", "gemma"], {
        MISMEM_INSTALL_GEMMA_PORT: "18230",
      });

      expect(written(box, "MISMEM_EMBEDDING_URL")).toBe("http://127.0.0.1:18231");
      expect(stdout).toContain("lo ocupa otra cosa");
    },
    INSTALL_TIMEOUT_MS,
  );

  it(
    "mueve el puerto de los embeddings cuando lo ocupa algo que no los sirve",
    async () => {
      const box = sandbox();
      await occupy(18180, false);
      const { stdout } = await install(box, ["--embeddings", "gemma"], {
        MISMEM_INSTALL_GEMMA_PORT: "18180",
      });
      expect(written(box, "MISMEM_EMBEDDING_URL")).toBe("http://127.0.0.1:18181");
      expect(stdout).toContain("--port 18181");
    },
    INSTALL_TIMEOUT_MS,
  );

  it(
    "se queda en el puerto pedido cuando está libre",
    async () => {
      const box = sandbox();
      const { stdout } = await install(box, ["--embeddings", "gemma"], {
        MISMEM_INSTALL_GEMMA_PORT: "18190",
      });
      expect(written(box, "MISMEM_EMBEDDING_URL")).toBe("http://127.0.0.1:18190");
      expect(stdout).toContain("--port 18190");
    },
    INSTALL_TIMEOUT_MS,
  );

  it(
    "usa el servidor de embeddings que ya responde en el puerto en vez de mudarse",
    async () => {
      const box = sandbox();
      await occupy(18200, true);
      await install(box, ["--embeddings", "gemma"], { MISMEM_INSTALL_GEMMA_PORT: "18200" });
      expect(written(box, "MISMEM_EMBEDDING_URL")).toBe("http://127.0.0.1:18200");
    },
    INSTALL_TIMEOUT_MS,
  );

  it(
    "respeta el puerto que escribió una instalación anterior",
    async () => {
      const box = sandbox();
      mkdirSync(join(box.home, ".config/mismem"), { recursive: true });
      writeFileSync(
        box.envFile,
        "MISMEM_EMBEDDING_URL=http://127.0.0.1:18210\nMISMEM_EMBEDDING_MODEL=embeddinggemma-2\n",
      );
      await install(box, ["--embeddings", "gemma"]);
      expect(written(box, "MISMEM_EMBEDDING_URL")).toBe("http://127.0.0.1:18210");
    },
    INSTALL_TIMEOUT_MS,
  );

  it(
    "cuando pnpm falla, su error se ve en vez de desaparecer",
    async () => {
      const box = sandbox();
      // pnpm writes its errors to stdout, so `>/dev/null` discarded exactly the line that says
      // why the install aborted: the script failed with no output at all.
      writeFileSync(join(box.bin, "pnpm"), '#!/bin/sh\necho "ERR_PNPM_DE_PEGA: el lockfile no cuadra"\nexit 1\n');
      chmodSync(join(box.bin, "pnpm"), 0o755);

      await expect(install(box, [])).rejects.toMatchObject({
        stdout: expect.stringContaining("ERR_PNPM_DE_PEGA"),
      });
    },
    INSTALL_TIMEOUT_MS,
  );

  it(
    "desde el repo sin pnpm explica qué falta en vez de volcar un error de npm",
    async () => {
      const box = sandbox();
      // The repo ships only pnpm-lock.yaml, so `npm ci` could never have worked.
      const path = await withoutPnpm(box, box.env.PATH ?? "");
      // A bare "pnpm" is also matched by "pnpm: command not found", which is what shows up without
      // the guard: the output has to be the one that explains what to do.
      await expect(install({ ...box, env: { ...box.env, PATH: path } }, [])).rejects.toMatchObject({
        stdout: expect.stringContaining("Desde el repo hace falta pnpm"),
      });
    },
    INSTALL_TIMEOUT_MS,
  );
});
