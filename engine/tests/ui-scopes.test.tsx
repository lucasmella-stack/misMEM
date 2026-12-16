// @vitest-environment jsdom
// A memory imported from ChatGPT leaves one scope per conversation: the sidebar had to paint
// 1818 rows, which stretched the viewer's document to 72512px over a 905px window.

import { cleanup, render, screen } from "@testing-library/react";
import { userEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import type { ScopeCount } from "../ui/src/api";
import { Scopes, VISIBLE_SCOPES } from "../ui/src/components/Scopes";
import { installDomStubs } from "./support/dom";

installDomStubs();

afterEach(cleanup);

function muchos(n: number): ScopeCount[] {
  return Array.from({ length: n }, (_, i) => ({
    scope: `chatgpt/${String(i).padStart(4, "0")}-conversacion`,
    memories: 1,
    traits: 0,
    episodes_pending: 0,
    episodes_consolidated: 0,
  }));
}

function pintar(scopes: ScopeCount[], current?: string) {
  return render(
    <Scopes scopes={scopes} isPending={false} error={undefined} current={current} onChange={() => {}} />,
  );
}

// "Toda la memoria" is always there, so the row count is the cap plus one.
function filas(): number {
  return screen.getAllByRole("button").length;
}

describe("barra de ámbitos", () => {
  it("no pinta más filas que el tope aunque lleguen 1818 ámbitos", () => {
    pintar(muchos(1818));
    expect(filas()).toBe(VISIBLE_SCOPES + 1);
  });

  it("dice cuántos quedan fuera, para que no parezcan perdidos", () => {
    pintar(muchos(1818));
    expect(screen.getByRole("status").textContent).toContain("1818");
  });

  it("pinta todos cuando caben, sin filtro ni aviso", () => {
    pintar(muchos(12));
    expect(filas()).toBe(13);
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("deja llegar por el filtro a uno que quedó fuera del tope", async () => {
    pintar(muchos(1818));
    expect(screen.queryByText("chatgpt/1700-conversacion")).toBeNull();
    await userEvent.type(screen.getByRole("searchbox", { name: /filtrar/i }), "1700");
    expect(screen.getByText("chatgpt/1700-conversacion")).toBeTruthy();
  });

  it("sigue mostrando el ámbito elegido aunque esté fuera del tope", () => {
    pintar(muchos(1818), "chatgpt/1700-conversacion");
    expect(screen.getByText("chatgpt/1700-conversacion")).toBeTruthy();
  });
});
