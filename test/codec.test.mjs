import test from 'node:test';
import assert from 'node:assert/strict';
import {packPoses, unpackPoses, packPolygon, unpackPolygon, packPalettes} from '../scripts/codec.mjs';

test('poses match the documented Solidity big-endian wire format', () => {
  const poses = [{proto: 0, x: -20, y: 30, angleDeg: 45, reflected: false}, {proto: 15, x: -32768, y: 32767, angleDeg: 359, reflected: true}];
  const packed = packPoses(poses);
  assert.equal(packed, '0x0000ffec001e002d800f80007fff0167');
  assert.deepEqual(unpackPoses(packed), poses);
});

test('polygons round trip without dropping the sign or inserting a closing vertex', () => {
  const ring = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
  assert.equal(packPolygon(ring), '0xfff6fff6000afff6000a000afff6000a');
  assert.deepEqual(unpackPolygon(packPolygon(ring)), ring);
});

test('palettes preserve individual groups and RGB bytes', () => {
  assert.deepEqual(packPalettes([['#73ED1D', '#D5F122', '#F4C12A'], ['#F019A9']]), {palette: '0x73ed1dd5f122f4c12af019a9', paletteSizes: '0x0301'});
});

test('invalid inputs never silently truncate or quantize', () => {
  for (const bad of [{x: 0.1}, {y: 32768}, {proto: 16}, {angleDeg: -1}, {angleDeg: 360}, {reflected: 1}]) {
    assert.throws(() => packPoses([{proto: 0, x: 0, y: 0, angleDeg: 0, ...bad}]));
  }
  for (const packed of ['0x0', '00', '0xzz', '0x', '0x0000']) assert.throws(() => unpackPoses(packed));
  assert.throws(() => packPolygon([[0, 0], [1, 0]]));
  assert.throws(() => packPalettes([]));
  assert.throws(() => packPalettes([['red']]));
});
