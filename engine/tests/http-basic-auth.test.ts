import { describe, it, expect } from "vitest";
import { checkBasicAuth } from "../src/http/guard.js";

const auth = { user: "brain", pass: "s3cret:with:colons" };
const header = (user: string, pass: string): string =>
  `Basic ${Buffer.from(`${user}:${pass}`, "utf8").toString("base64")}`;

describe("http-guard: checkBasicAuth", () => {
  it("deja pasar todo cuando no hay credenciales configuradas", () => {
    expect(checkBasicAuth(undefined, null)).toBe(true);
    expect(checkBasicAuth("Basic garbage", null)).toBe(true);
  });

  it("acepta las credenciales correctas, incluso una contraseña con dos puntos", () => {
    expect(checkBasicAuth(header("brain", "s3cret:with:colons"), auth)).toBe(true);
  });

  it("rechaza una cabecera que falta", () => {
    expect(checkBasicAuth(undefined, auth)).toBe(false);
  });

  it("rechaza un esquema que no es Basic", () => {
    expect(checkBasicAuth("Bearer s3cret", auth)).toBe(false);
  });

  it("rechaza un usuario o una contraseña equivocados", () => {
    expect(checkBasicAuth(header("other", "s3cret:with:colons"), auth)).toBe(false);
    expect(checkBasicAuth(header("brain", "nope"), auth)).toBe(false);
  });

  it("rechaza un valor que es un prefijo o una extensión del real", () => {
    expect(checkBasicAuth(header("brain", "s3cret"), auth)).toBe(false);
    expect(checkBasicAuth(header("brain", "s3cret:with:colons!"), auth)).toBe(false);
  });

  it("rechaza un contenido sin dos puntos", () => {
    expect(checkBasicAuth(`Basic ${Buffer.from("brain").toString("base64")}`, auth)).toBe(false);
  });
});
