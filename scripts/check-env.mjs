#!/usr/bin/env node
/**
 * NIVARA environment check.
 *
 * Reports whether each required variable is present and well-formed.
 * It NEVER prints a value — only presence, length and a coarse shape check —
 * so it is safe to run while screen-sharing or to paste into a chat.
 *
 *   npm run check:env
 */

import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

const ENV_FILE = resolve(process.cwd(), ".env.local");

const CHECKS = [
  {
    key: "NEXT_PUBLIC_SUPABASE_URL",
    required: true,
    phase: "3",
    valid: (v) => /^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(v),
    hint: "should look like https://<project-ref>.supabase.co",
  },
  {
    key: "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    required: true,
    phase: "3",
    valid: (v) => v.startsWith("sb_publishable_") || v.startsWith("eyJ"),
    hint: "Supabase → Project Settings → API Keys → publishable (or legacy anon)",
  },
  {
    key: "SUPABASE_SERVICE_ROLE_KEY",
    required: true,
    phase: "4",
    secret: true,
    valid: (v) => v.startsWith("sb_secret_") || v.startsWith("eyJ"),
    hint: "Supabase → Project Settings → API Keys → service_role (keep it private)",
  },
  {
    key: "ANTHROPIC_API_KEY",
    required: false,
    phase: "6",
    secret: true,
    valid: (v) => v.startsWith("sk-"),
    hint: "needed for AI image analysis",
  },
  {
    key: "AI_VISION_PROVIDER",
    required: false,
    phase: "6",
    valid: (val) => ["anthropic"].includes(val),
    hint: 'optional; defaults to "anthropic"',
  },
  {
    key: "ANTHROPIC_VISION_MODEL",
    required: false,
    phase: "6",
    valid: (val) => val.length > 3,
    hint: "optional; pins an exact vision model id",
  },
];

function parseEnvFile(path) {
  const out = {};
  if (!existsSync(path)) return out;
  for (const line of readFileSync(path, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[key] = value;
  }
  return out;
}

const fileEnv = parseEnvFile(ENV_FILE);

console.log("");
if (!existsSync(ENV_FILE)) {
  console.log("  .env.local  NOT FOUND");
  console.log("  Rename env.local.txt to .env.local, then run this again.\n");
  process.exit(1);
}
console.log("  Reading .env.local\n");

let blocking = 0;
let optionalMissing = 0;

for (const check of CHECKS) {
  const value = (fileEnv[check.key] ?? process.env[check.key] ?? "").trim();
  const label = check.key.padEnd(38);

  if (!value) {
    if (check.required) {
      blocking += 1;
      console.log(`  MISSING   ${label} required for Phase ${check.phase}`);
      console.log(`            ${check.hint}`);
    } else {
      optionalMissing += 1;
      console.log(`  pending   ${label} not needed until Phase ${check.phase}`);
    }
    continue;
  }

  // Presence and length only — never the value itself.
  const shape = check.valid(value) ? "OK      " : "SUSPECT ";
  if (!check.valid(value)) blocking += check.required ? 1 : 0;
  console.log(
    `  ${shape}  ${label} set (${value.length} chars)${check.secret ? " · secret, not shown" : ""}`,
  );
  if (!check.valid(value)) console.log(`            expected: ${check.hint}`);
}

console.log("");
if (blocking > 0) {
  console.log(`  ${blocking} problem(s) to fix before the app will run.\n`);
  process.exit(1);
}
console.log(
  `  Environment OK.${optionalMissing ? ` ${optionalMissing} optional value(s) still pending.` : ""}\n`,
);
