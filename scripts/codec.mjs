/** Browser-compatible codecs for the planes-v1 ABI. No dependencies or implicit quantization. */
const integer = (value, min, max, label) => {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${label} must be an integer from ${min} to ${max}`);
  }
  return value;
};
const hex = data => '0x' + Array.from(data, b => b.toString(16).padStart(2, '0')).join('');
const bytes = data => {
  if (typeof data !== 'string' || !/^0x(?:[0-9a-fA-F]{2})*$/.test(data)) {
    throw new TypeError('Expected even-length 0x-prefixed hex');
  }
  return Uint8Array.from(data.slice(2).match(/../g) ?? [], b => parseInt(b, 16));
};

export function packPoses(poses) {
  if (!Array.isArray(poses) || poses.length < 1 || poses.length > 128) throw new RangeError('1..128 poses required');
  const data = new Uint8Array(poses.length * 8);
  const view = new DataView(data.buffer);
  poses.forEach(({proto, x, y, angleDeg, reflected = false}, i) => {
    if (typeof reflected !== 'boolean') throw new TypeError('reflected must be boolean');
    view.setUint16(i * 8, integer(proto, 0, 15, 'proto') | (reflected ? 0x8000 : 0));
    view.setInt16(i * 8 + 2, integer(x, -32768, 32767, 'x'));
    view.setInt16(i * 8 + 4, integer(y, -32768, 32767, 'y'));
    view.setUint16(i * 8 + 6, integer(angleDeg, 0, 359, 'angleDeg'));
  });
  return hex(data);
}

export function unpackPoses(packed) {
  const data = bytes(packed);
  if (data.length === 0 || data.length % 8 !== 0 || data.length > 1024) throw new RangeError('Invalid pose length');
  const view = new DataView(data.buffer);
  return Array.from({length: data.length / 8}, (_, i) => {
    const raw = view.getUint16(i * 8);
    return {proto: integer(raw & 0x7fff, 0, 15, 'proto'), x: view.getInt16(i * 8 + 2), y: view.getInt16(i * 8 + 4), angleDeg: integer(view.getUint16(i * 8 + 6), 0, 359, 'angleDeg'), reflected: Boolean(raw & 0x8000)};
  });
}

export function packPolygon(vertices) {
  if (!Array.isArray(vertices) || vertices.length < 3 || vertices.length > 128) throw new RangeError('3..128 vertices required');
  const data = new Uint8Array(vertices.length * 4);
  const view = new DataView(data.buffer);
  vertices.forEach(([x, y], i) => {
    view.setInt16(i * 4, integer(x, -32768, 32767, 'x'));
    view.setInt16(i * 4 + 2, integer(y, -32768, 32767, 'y'));
  });
  return hex(data);
}

export function unpackPolygon(packed) {
  const data = bytes(packed);
  if (data.length % 4 !== 0 || data.length < 12 || data.length > 512) throw new RangeError('Invalid polygon length');
  const view = new DataView(data.buffer);
  return Array.from({length: data.length / 4}, (_, i) => [view.getInt16(i * 4), view.getInt16(i * 4 + 2)]);
}

export function packPalettes(palettes) {
  if (!Array.isArray(palettes) || palettes.length < 1 || palettes.length > 7) throw new RangeError('1..7 palettes required');
  const sizes = [];
  let palette = '0x';
  for (const stops of palettes) {
    if (!Array.isArray(stops) || stops.length < 1 || stops.length > 8) throw new RangeError('1..8 stops per palette required');
    sizes.push(stops.length);
    for (const stop of stops) {
      if (typeof stop !== 'string' || !/^#[0-9a-fA-F]{6}$/.test(stop)) throw new TypeError('Stops must be #RRGGBB');
      palette += stop.slice(1).toLowerCase();
    }
  }
  return {palette, paletteSizes: hex(sizes)};
}
