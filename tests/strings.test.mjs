import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const read = (name) =>
  readFile(new URL(`../src/${name}`, import.meta.url), "utf8");

const context = {};
context.window = context;
vm.runInNewContext(await read("strings.js"), context);
const STRINGS = context.IG_PLUS_STRINGS;

const lookUp = (root, path) =>
  path.split(".").reduce((value, key) => value?.[key], root);

test("every string camera.js uses exists", async () => {
  const source = await read("camera.js");
  const paths = [...source.matchAll(/\bTEXT\.([\w.]+)/g)].map(
    (match) => match[1],
  );
  assert.ok(paths.length > 50);
  for (const path of paths) {
    assert.notEqual(lookUp(STRINGS, path), undefined, `TEXT.${path}`);
  }
});

test("every string the popup uses exists", async () => {
  const keys = [
    ...(await read("popup.html")).matchAll(/data-text="(\w+)"/g),
    ...(await read("popup.js")).matchAll(/\bTEXT\.(\w+)/g),
  ].map((match) => match[1]);
  assert.ok(keys.length >= 5);
  for (const key of keys) {
    assert.notEqual(STRINGS.popup[key], undefined, `popup.${key}`);
  }
});

test("every Google Photos error background.js reports has words", async () => {
  const source = await read("background.js");
  // Plain codes, then codes with a detail after a colon.
  const codes = [
    ...source.matchAll(/new Error\("([\w-]+)"\)/g),
    ...source.matchAll(/`([\w-]+):\$\{/g),
  ].map((match) => match[1]);
  assert.deepEqual(
    [...new Set(codes)].sort(),
    Object.keys(STRINGS.errors.photos).sort(),
  );
});

// So they can be edited without knowing JavaScript.
test("the strings are plain text", () => {
  const check = (value, path) => {
    if (typeof value === "object") {
      for (const [key, inner] of Object.entries(value)) {
        check(inner, `${path}.${key}`);
      }
    } else {
      assert.equal(typeof value, "string", path);
    }
  };
  check(STRINGS, "STRINGS");
});

test("the strings cannot be changed by the page", () => {
  assert.ok(Object.isFrozen(STRINGS));
  assert.ok(Object.isFrozen(STRINGS.errors.photos));
});
