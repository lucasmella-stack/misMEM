import { afterEach, describe, expect, it } from "vitest";
import { wallClock } from "./support/wall-clock.js";

const original = process.env.MISMEM_TEST_SLOWNESS;

afterEach(() => {
  if (original === undefined) delete process.env.MISMEM_TEST_SLOWNESS;
  else process.env.MISMEM_TEST_SLOWNESS = original;
});

describe("presupuestos de reloj de los tests", () => {
  it("deja el valor tal cual en una máquina normal", () => {
    delete process.env.MISMEM_TEST_SLOWNESS;
    expect(wallClock(3_000)).toBe(3_000);
  });

  it("escala el valor por el factor que pide un agente lento", () => {
    process.env.MISMEM_TEST_SLOWNESS = "6";
    expect(wallClock(3_000)).toBe(18_000);
  });

  it("acepta un factor fraccionario y devuelve un entero", () => {
    process.env.MISMEM_TEST_SLOWNESS = "2.5";
    expect(wallClock(1_000)).toBe(2_500);
    expect(Number.isInteger(wallClock(999))).toBe(true);
  });

  for (const value of ["", "   ", "abc", "0", "-3", "NaN", "Infinity"]) {
    it(`trata ${JSON.stringify(value)} como una máquina normal en vez de romper el presupuesto`, () => {
      process.env.MISMEM_TEST_SLOWNESS = value;
      expect(wallClock(3_000)).toBe(3_000);
    });
  }
});
