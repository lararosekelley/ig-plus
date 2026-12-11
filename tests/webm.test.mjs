import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const context = {};
context.window = context;
vm.runInNewContext(
  await readFile(new URL("../src/webm.js", import.meta.url), "utf8"),
  context,
);
const { withWebmDuration } = context.IG_PLUS_WEBM;

// Builds EBML elements the way browser recorders lay them out.
const UNKNOWN = [0x01, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff];
const size = (length) =>
  length < 0x7f
    ? [0x80 | length]
    : [0x01, 0, 0, 0, 0, 0, length >> 8, length & 0xff];
const element = (id, data, sizeBytes = size(data.length)) => [
  ...id,
  ...sizeBytes,
  ...data,
];
const float = (value, bytes = 8) => {
  const view = new DataView(new ArrayBuffer(bytes));
  if (bytes === 8) {
    view.setFloat64(0, value);
  } else {
    view.setFloat32(0, value);
  }
  return [...new Uint8Array(view.buffer)];
};

const HEADER = element(
  [0x1a, 0x45, 0xdf, 0xa3],
  element([0x42, 0x82], [...Buffer.from("webm")]),
);
const TRACKS = element([0x16, 0x54, 0xae, 0x6b], [1, 2, 3, 4, 5]);
const CLUSTER = element([0x1f, 0x43, 0xb6, 0x75], [9, 8, 7, 6], UNKNOWN);
const timecodeScale = (scale) =>
  element([0x2a, 0xd7, 0xb1], [scale >> 16, (scale >> 8) & 0xff, scale & 0xff]);
const duration = (value, bytes) => element([0x44, 0x89], float(value, bytes));
const muxingApp = element([0x4d, 0x80], [...Buffer.from("test")]);

function webm(infoFields) {
  return new Uint8Array([
    ...HEADER,
    ...element([0x18, 0x53, 0x80, 0x67], [], UNKNOWN),
    // Firefox writes an empty SeekHead before the Info.
    ...element([0x11, 0x4d, 0x9b, 0x74], [], size(0)),
    ...element([0x15, 0x49, 0xa9, 0x66], infoFields.flat()),
    ...TRACKS,
    ...CLUSTER,
  ]);
}

// Reads the Duration from the Info, and returns what follows the Info.
function readInfo(bytes) {
  const vint = (at) => {
    const length = Math.clz32(bytes[at]) - 23;
    let value = bytes[at] & (0xff >> length);
    for (let i = 1; i < length; i++) {
      value = value * 256 + bytes[at + i];
    }
    return { value, length };
  };
  const infoAt = bytes.findIndex(
    (_, at) =>
      bytes[at] === 0x15 &&
      bytes[at + 1] === 0x49 &&
      bytes[at + 2] === 0xa9 &&
      bytes[at + 3] === 0x66,
  );
  const infoSize = vint(infoAt + 4);
  const start = infoAt + 4 + infoSize.length;
  const end = start + infoSize.value;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  let durationValue;
  for (let at = start; at < end;) {
    const idLength = Math.clz32(bytes[at]) - 23;
    const id = [...bytes.subarray(at, at + idLength)];
    const fieldSize = vint(at + idLength);
    const data = at + idLength + fieldSize.length;
    if (id[0] === 0x44 && id[1] === 0x89) {
      durationValue =
        fieldSize.value === 8 ? view.getFloat64(data) : view.getFloat32(data);
    }
    at = data + fieldSize.value;
  }
  return { duration: durationValue, after: [...bytes.subarray(end)] };
}

test("sets the zero Duration Firefox records", () => {
  const input = webm([timecodeScale(1000000), duration(0), muxingApp]);
  const output = withWebmDuration(input, 2500);
  assert.equal(output.length, input.length);
  const { duration: value, after } = readInfo(output);
  assert.equal(value, 2500);
  assert.deepEqual(after, [...TRACKS, ...CLUSTER]);
});

test("adds a Duration when the recorder left it out", () => {
  const input = webm([timecodeScale(1000000), muxingApp]);
  const output = withWebmDuration(input, 3000);
  const { duration: value, after } = readInfo(output);
  assert.equal(value, 3000);
  assert.deepEqual(after, [...TRACKS, ...CLUSTER]);
});

test("counts the Duration in the file's own timecode scale", () => {
  const input = webm([timecodeScale(1000), duration(0)]);
  assert.equal(readInfo(withWebmDuration(input, 2000)).duration, 2000000);
});

test("sets a Duration stored in four bytes", () => {
  const input = webm([timecodeScale(1000000), duration(0, 4)]);
  assert.equal(readInfo(withWebmDuration(input, 1500)).duration, 1500);
});

test("leaves the recording itself unchanged", () => {
  const input = webm([timecodeScale(1000000), duration(0)]);
  const copy = input.slice();
  withWebmDuration(input, 1000);
  assert.deepEqual(input, copy);
});

test("returns bytes it cannot read as they are", () => {
  const notWebm = new Uint8Array([
    0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70,
  ]);
  assert.equal(withWebmDuration(notWebm, 1000), notWebm);
  const unknownHeader = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, ...UNKNOWN]);
  assert.equal(withWebmDuration(unknownHeader, 1000), unknownHeader);
});
