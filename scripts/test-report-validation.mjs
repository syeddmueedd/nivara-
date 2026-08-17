#!/usr/bin/env node
/**
 * Unit tests for the report validation rules.
 *
 * These are the rules the server action relies on, including the image-path
 * ownership check — a security control, not a convenience. Run with:
 *
 *   npm test
 *
 * No test framework: node:test is built in.
 */

import test from "node:test";
import assert from "node:assert/strict";
import { loadTs } from "./ts-loader.mjs";

const v = loadTs("lib/reports/validation.ts");

const OWNER = "11111111-2222-3333-4444-555555555555";
const OTHER = "99999999-8888-7777-6666-555555555555";

test("image type allow-list matches the storage bucket", () => {
  assert.equal(v.validateImageFile({ type: "image/jpeg", size: 1000 }).ok, true);
  assert.equal(v.validateImageFile({ type: "image/png", size: 1000 }).ok, true);
  assert.equal(v.validateImageFile({ type: "image/webp", size: 1000 }).ok, true);
  assert.equal(v.validateImageFile({ type: "application/pdf", size: 1000 }).ok, false);
  assert.equal(v.validateImageFile({ type: "text/html", size: 1000 }).ok, false);
  assert.equal(v.validateImageFile({ type: "image/svg+xml", size: 1000 }).ok, false);
});

test("image size bounds", () => {
  assert.equal(v.validateImageFile({ type: "image/jpeg", size: 0 }).ok, false);
  assert.equal(
    v.validateImageFile({ type: "image/jpeg", size: v.MAX_IMAGE_BYTES }).ok,
    true,
  );
  assert.equal(
    v.validateImageFile({ type: "image/jpeg", size: v.MAX_IMAGE_BYTES + 1 }).ok,
    false,
  );
});

test("coordinate bounds", () => {
  assert.equal(v.validateCoordinates(19.1136, 72.8697).ok, true);
  assert.equal(v.validateCoordinates(-90, -180).ok, true);
  assert.equal(v.validateCoordinates(91, 0).ok, false);
  assert.equal(v.validateCoordinates(0, 181).ok, false);
  assert.equal(v.validateCoordinates(null, 72.8).ok, false);
  assert.equal(v.validateCoordinates(NaN, 72.8).ok, false);
  assert.equal(v.validateCoordinates(0, 0).ok, false, "0,0 is an unset value");
});

test("image path must belong to the caller", () => {
  const good = `${OWNER}/2f1c0b6a-1111-4222-8333-444455556666.jpg`;
  assert.equal(v.validateImagePath(good, OWNER).ok, true);

  // Someone else's folder — the whole point of the check.
  assert.equal(v.validateImagePath(good, OTHER).ok, false);

  // Traversal and shape attacks.
  assert.equal(v.validateImagePath(`${OWNER}/../secrets.jpg`, OWNER).ok, false);
  assert.equal(v.validateImagePath(`${OWNER}/a.jpg/../../b.jpg`, OWNER).ok, false);
  assert.equal(v.validateImagePath(`/etc/passwd`, OWNER).ok, false);
  assert.equal(v.validateImagePath(`${OWNER}/shell.php`, OWNER).ok, false);
  assert.equal(v.validateImagePath(`${OWNER}/a.jpg?x=1`, OWNER).ok, false);
  assert.equal(v.validateImagePath("", OWNER).ok, false);
  // A prefix that merely starts with the owner id must not pass.
  assert.equal(
    v.validateImagePath(`${OWNER}extra/2f1c0b6a-1111-4222-8333-444455556666.jpg`, OWNER).ok,
    false,
  );
});

test("description length matches the database CHECK", () => {
  assert.equal(v.validateDescription("x".repeat(v.MAX_DESCRIPTION_LENGTH)).ok, true);
  assert.equal(v.validateDescription("x".repeat(v.MAX_DESCRIPTION_LENGTH + 1)).ok, false);
});

test("coordinate parsing handles what people actually paste", () => {
  const expect = (input, lat, lng) => {
    const parsed = v.parseCoordinates(input);
    assert.ok(parsed, `failed to parse: ${input}`);
    assert.equal(parsed.lat, lat);
    assert.equal(parsed.lng, lng);
  };

  expect("19.1136, 72.8697", 19.1136, 72.8697);
  expect("19.1136 72.8697", 19.1136, 72.8697);
  expect("https://www.google.com/maps/@19.1136,72.8697,17z", 19.1136, 72.8697);
  expect("https://maps.google.com/?q=19.1136,72.8697", 19.1136, 72.8697);
  expect("https://www.google.com/maps/place/X/@1,2,17z/data=!3d19.1136!4d72.8697", 19.1136, 72.8697);
  expect("-33.8688, 151.2093", -33.8688, 151.2093);

  assert.equal(v.parseCoordinates(""), null);
  assert.equal(v.parseCoordinates("near the bus stop"), null);
  assert.equal(v.parseCoordinates("https://maps.app.goo.gl/abc123"), null);
  assert.equal(v.parseCoordinates("999, 999"), null);
});

test("byte formatting", () => {
  assert.equal(v.formatBytes(512), "512 B");
  assert.equal(v.formatBytes(2048), "2 KB");
  assert.equal(v.formatBytes(5 * 1024 * 1024), "5.0 MB");
});
