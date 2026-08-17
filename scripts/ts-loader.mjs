/**
 * Minimal TypeScript module loader for the test scripts.
 *
 * Transpiles a .ts file in memory and resolves `@/…` and relative imports
 * recursively, so tests run against the real source with no build step and no
 * test framework. Bare specifiers fall through to Node's own resolver.
 *
 * Only used by scripts/test-*.mjs. Never shipped to the browser.
 */

import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import ts from "typescript";

const nodeRequire = createRequire(import.meta.url);
const cache = new Map();

function resolveSpecifier(specifier, fromDir) {
  let base;
  if (specifier.startsWith("@/")) {
    base = resolve(process.cwd(), specifier.slice(2));
  } else if (specifier.startsWith(".")) {
    base = resolve(fromDir, specifier);
  } else {
    return null; // node_modules
  }

  const candidates = [
    `${base}.ts`,
    `${base}.tsx`,
    join(base, "index.ts"),
    join(base, "index.tsx"),
    base,
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

export function loadTs(filePath) {
  const absolute = resolve(process.cwd(), filePath);
  if (cache.has(absolute)) return cache.get(absolute);

  const { outputText } = ts.transpileModule(readFileSync(absolute, "utf8"), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.Preserve,
    },
  });

  const mod = { exports: {} };
  cache.set(absolute, mod.exports);

  const scopedRequire = (specifier) => {
    const resolved = resolveSpecifier(specifier, dirname(absolute));
    return resolved ? loadTs(resolved) : nodeRequire(specifier);
  };

  new Function("exports", "require", "module", "__filename", "__dirname", outputText)(
    mod.exports,
    scopedRequire,
    mod,
    absolute,
    dirname(absolute),
  );

  cache.set(absolute, mod.exports);
  return mod.exports;
}
