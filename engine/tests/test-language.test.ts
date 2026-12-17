// The mirror of the `lang` rule in comments.test.ts: comments go in English and the titles of
// `it()` and `describe()` in Spanish, so this one looks for English instead of Spanish.

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const TESTS = fileURLToPath(new URL("./", import.meta.url));
const ENGINE = fileURLToPath(new URL("../", import.meta.url));

// Only words that are English and not Spanish, and that no identifier of this repository
// spells out; two of them are needed because a title may quote an English name on its own.
const FUNCTION_WORDS = new Set(
  (
    "the and with without when what which who that this these those from into for its it is are " +
    "was were be been being does did should would could must can cannot will shall every each " +
    "only both instead nothing something anything whole than then there their they them but not " +
    "has have had while after before during between through about over under again still even " +
    "never always already yet too many few more less most least same other another such own just " +
    "also because since until unless whether however of to in on at by"
  ).split(" "),
);

// Third person singular: no Spanish verb ends in -s, so one of these is enough on its own,
// while the function words above need two. The list is what the suite uses, not the language.
const VERBS = new Set(
  (
    "accepts adds allows announces answers appends asks binds builds calls caps carries checks " +
    "cites clamps classifies closes comes counts covers creates cuts deletes draws drops exists " +
    "exports fails falls filters finds floors gets gives goes handles hides holds honours ignores " +
    "imports includes keeps knows leaves lets lists loads makes maps moves names needs omits opens " +
    "orders parses passes picks points prints raises reads refuses rejects reports respects " +
    "resolves rethrows retries returns rolls routes runs says scans sees sends serves sets shows " +
    "skips sorts splits starts stops stores strengthens takes tells throws tightens treats updates " +
    "uses waits works wraps writes"
  ).split(" "),
);

// A title names functions, columns and environment variables: a token with an underscore, a dot,
// a slash or an inner capital is one of those, never prose.
const IDENTIFIER = /[A-Za-z$][\w$]*(?:[._/][\w$]+)+|\b[a-z$][\w$]*[A-Z][\w$]*/g;
const TITLE = /\b(?:it|describe|test)(?:\.\w+)?\(\s*"((?:[^"\\]|\\.)+)"/g;

function englishWords(title: string): string[] {
  const text = title.replace(IDENTIFIER, " ");
  const words = [...new Set(text.toLowerCase().match(/[a-z]+/g) ?? [])];
  const verbs = words.filter((word) => VERBS.has(word));
  const plain = words.filter((word) => FUNCTION_WORDS.has(word));
  return verbs.length > 0 || plain.length >= 2 ? [...verbs, ...plain] : [];
}

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) walk(full, out);
    else if (full.endsWith(".test.ts") || full.endsWith(".test.tsx")) out.push(full);
  }
  return out;
}

function titlesInEnglish(): string[] {
  const found: string[] = [];
  for (const file of walk(TESTS)) {
    const rel = relative(ENGINE, file).split(sep).join("/");
    const text = readFileSync(file, "utf8");
    for (const line of text.split("\n").entries()) {
      const [index, source] = line;
      for (const match of source.matchAll(TITLE)) {
        const title = match[1] ?? "";
        const words = englishWords(title);
        if (words.length > 0) found.push(`${rel}:${index + 1}: ${title} [${words.join(" ")}]`);
      }
    }
  }
  return found;
}

describe("idioma de los títulos", () => {
  it("ninguna descripción de it() o describe() está en inglés", () => {
    expect(titlesInEnglish()).toEqual([]);
  });

  it("distingue la prosa inglesa de un título que sólo nombra identificadores", () => {
    expect(englishWords("returns the rows of each layer")).toEqual(["returns", "the", "of", "each"]);
    expect(englishWords("creates a new trait")).toEqual(["creates"]);
    expect(englishWords("use_count y co_use")).toEqual([]);
    expect(englishWords("MISMEM_REINFORCE_ON_RECALL")).toEqual([]);
    expect(englishWords("recall sin aciertos nombra los ámbitos con contenido")).toEqual([]);
    expect(englishWords("devuelve 415 para un POST /mcp que no es JSON")).toEqual([]);
  });
});
