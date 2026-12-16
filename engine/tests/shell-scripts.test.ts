// Static guard over scripts/: shellcheck --severity=error does not know this family of bug, and it
// cost a silent wrong answer twice in the same script.

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SCRIPTS = new URL("../../scripts/", import.meta.url).pathname;

const shellScripts = (): { name: string; text: string }[] =>
  readdirSync(SCRIPTS)
    .filter((name) => name.endsWith(".sh"))
    .map((name) => ({ name, text: readFileSync(join(SCRIPTS, name), "utf8") }));

/**
 * A consumer that stops reading before its producer stops writing: the producer dies of SIGPIPE and
 * `pipefail` turns that into a failed pipeline, so the answer is wrong, not just noisy.
 */
const EARLY_EXIT = /\|\s*(timeout\s+\d+\s+)?(grep\s+-[a-zA-Z]*q|head\b|read\b)/;

describe("scripts de shell", () => {
  it("ninguno canaliza hacia un consumidor que corta la tubería teniendo pipefail", () => {
    const offending = shellScripts().flatMap(({ name, text }) => {
      if (!/set -[a-z]*o pipefail|set -o pipefail/.test(text)) return [];
      return text
        .split("\n")
        .map((line, index) => ({ line, number: index + 1 }))
        .filter(({ line }) => !line.trimStart().startsWith("#") && EARLY_EXIT.test(line))
        .map(({ number }) => `${name}:${number}`);
    });

    expect(offending).toEqual([]);
  });
});
