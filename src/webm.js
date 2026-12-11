// Runs in the page's main world before camera.js, which records shared videos
// as WebM in browsers that cannot record MP4.
(() => {
  // Browsers record WebM without its length, or as 0 in Firefox's case, which
  // Instagram refuses. This sets the Duration in the file's Segment Info.
  // Returns the bytes unchanged if they are not laid out as a recorder writes
  // them.
  function withWebmDuration(bytes, durationMs) {
    // EBML IDs keep their length marker; sizes drop it. All-ones is unknown.
    const readId = (at) => {
      const length = Math.clz32(bytes[at]) - 23;
      let id = 0;
      for (let i = 0; i < length; i++) {
        id = id * 256 + bytes[at + i];
      }
      return { id, length };
    };
    const readSize = (at) => {
      const length = Math.clz32(bytes[at]) - 23;
      let size = bytes[at] & (0xff >> length);
      let unknown = size === 0xff >> length;
      for (let i = 1; i < length; i++) {
        size = size * 256 + bytes[at + i];
        unknown &&= bytes[at + i] === 0xff;
      }
      return { size: unknown ? Infinity : size, length };
    };
    const element = (at) => {
      const id = readId(at);
      const size = readSize(at + id.length);
      const data = at + id.length + size.length;
      return { id: id.id, sizeAt: at + id.length, size: size.size, data };
    };
    const SEGMENT = 0x18538067;
    const INFO = 0x1549a966;
    const TIMECODE_SCALE = 0x2ad7b1;
    const DURATION = 0x4489;
    const header = element(0);
    if (header.size === Infinity) {
      return bytes;
    }
    const segment = element(header.data + header.size);
    if (segment.id !== SEGMENT) {
      return bytes;
    }
    let at = segment.data;
    while (at < bytes.length) {
      const child = element(at);
      if (child.size === Infinity) {
        return bytes;
      }
      if (child.id === INFO) {
        let scale = 1000000;
        let existing;
        for (let inner = child.data; inner < child.data + child.size;) {
          const field = element(inner);
          if (field.id === TIMECODE_SCALE) {
            scale = 0;
            for (let i = 0; i < field.size; i++) {
              scale = scale * 256 + bytes[field.data + i];
            }
          } else if (field.id === DURATION) {
            existing = field;
          }
          inner = field.data + field.size;
        }
        const ticks = (durationMs * 1000000) / scale;
        if (existing) {
          if (existing.size !== 4 && existing.size !== 8) {
            return bytes;
          }
          const result = bytes.slice();
          const view = new DataView(result.buffer);
          if (existing.size === 8) {
            view.setFloat64(existing.data, ticks);
          } else {
            view.setFloat32(existing.data, ticks);
          }
          return result;
        }
        // The Info's size grows by the new element, written as 8 bytes so
        // any size fits.
        const end = child.data + child.size;
        const size = new Uint8Array(8);
        const grown = child.size + 11;
        new DataView(size.buffer).setUint32(4, grown);
        size[0] = 0x01;
        const duration = new Uint8Array(11);
        duration.set([0x44, 0x89, 0x88]);
        new DataView(duration.buffer).setFloat64(3, ticks);
        const result = new Uint8Array(
          bytes.length - (child.data - child.sizeAt) + 8 + 11,
        );
        result.set(bytes.subarray(0, child.sizeAt));
        result.set(size, child.sizeAt);
        result.set(bytes.subarray(child.data, end), child.sizeAt + 8);
        result.set(duration, child.sizeAt + 8 + child.size);
        result.set(bytes.subarray(end), child.sizeAt + 8 + child.size + 11);
        return result;
      }
      at = child.data + child.size;
    }
    return bytes;
  }

  window.IG_PLUS_WEBM = Object.freeze({ withWebmDuration });
})();
