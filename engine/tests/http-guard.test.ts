import { describe, it, expect } from "vitest";
import { bindHost, httpPort, loadAuth } from "../src/http/guard.js";

describe("http-guard: loadAuth", () => {
  it("sin ninguna variable no hay auth: es el uso local", () => {
    expect(loadAuth({})).toBeNull();
  });

  it("con las dos variables devuelve las credenciales", () => {
    expect(loadAuth({ MISMEM_AUTH_USER: "brain", MISMEM_AUTH_PASS: "s3cret" })).toEqual({
      user: "brain",
      pass: "s3cret",
    });
  });

  it("con sólo el usuario falla en vez de arrancar abierto", () => {
    expect(() => loadAuth({ MISMEM_AUTH_USER: "brain" })).toThrow(/MISMEM_AUTH_PASS/);
  });

  it("con sólo la contraseña falla en vez de arrancar abierto", () => {
    expect(() => loadAuth({ MISMEM_AUTH_PASS: "s3cret" })).toThrow(/MISMEM_AUTH_USER/);
  });

  it("una variable vacía cuenta como no definida", () => {
    expect(() => loadAuth({ MISMEM_AUTH_USER: "brain", MISMEM_AUTH_PASS: "" })).toThrow(
      /MISMEM_AUTH_PASS/,
    );
  });
});

describe("http-guard: httpPort", () => {
  it("sin MISMEM_HTTP_PORT escucha en 3200", () => {
    expect(httpPort({})).toBe(3200);
  });

  it("an explicit port wins", () => {
    expect(httpPort({ MISMEM_HTTP_PORT: "8080" })).toBe(8080);
  });

  it.each(["abc", "", "0", "-1", "NaN", "Infinity"])(
    "an unusable port (%j) falls back to 3200 instead of NaN",
    (value) => {
      expect(httpPort({ MISMEM_HTTP_PORT: value })).toBe(3200);
    },
  );
});

describe("http-guard: bindHost", () => {
  it("sin MISMEM_HTTP_HOST enlaza sólo loopback", () => {
    expect(bindHost({})).toBe("127.0.0.1");
  });

  it("un valor vacío cuenta como sin definir", () => {
    expect(bindHost({ MISMEM_HTTP_HOST: "" })).toBe("127.0.0.1");
  });

  it("un MISMEM_HTTP_HOST explícito gana, que es como los contenedores exponen 0.0.0.0", () => {
    expect(bindHost({ MISMEM_HTTP_HOST: "0.0.0.0" })).toBe("0.0.0.0");
  });
});
