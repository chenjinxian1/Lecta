import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { matrix } from '../../kejian/web/app/components/qr.js';

test('QR size grows with the text and finder patterns are in place', () => {
  const m = matrix('http://192.168.1.8:8771/pair?c=123456');
  assert.equal(m.length, 29);
  for (const [r, c] of [[0, 0], [0, 22], [22, 0]]) { assert.ok(m[r][c] && m[r + 3][c + 3]); assert.ok(!m[r + 1][c + 1]); }
  assert.throws(() => matrix('x'.repeat(300)));
});
