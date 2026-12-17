import { afterEach, describe, expect, it } from "vitest";
import { PassThrough } from "node:stream";
import { readStdin } from "../src/hooks/client.js";

const real = Object.getOwnPropertyDescriptor(process, "stdin")!;

function fakeStdin(isTTY: boolean): PassThrough {
  const stream = Object.assign(new PassThrough(), { isTTY });
  Object.defineProperty(process, "stdin", { value: stream, configurable: true });
  return stream;
}

afterEach(() => Object.defineProperty(process, "stdin", real));

describe("readStdin (compartido por los hooks de inject y de used)", () => {
  it("devuelve lo que llegó por la tubería cuando stdin termina", async () => {
    const s = fakeStdin(false);
    const p = readStdin();
    s.write('{"prompt":"hola"}');
    s.end();
    await expect(p).resolves.toBe('{"prompt":"hola"}');
  });

  it("devuelve una cadena vacía en un TTY sin esperar", async () => {
    fakeStdin(true);
    await expect(readStdin()).resolves.toBe("");
  });

  it("se rinde ante un stdin que nadie cierra", async () => {
    const s = fakeStdin(false);
    s.write("partial");
    const started = Date.now();
    await expect(readStdin()).resolves.toBe("partial");
    expect(Date.now() - started).toBeLessThan(4000);
  }, 6000);

  it("resuelve con lo que tiene cuando stdin da error", async () => {
    const s = fakeStdin(false);
    const p = readStdin();
    s.write("x");
    s.destroy(new Error("boom"));
    await expect(p).resolves.toBe("x");
  });
});
