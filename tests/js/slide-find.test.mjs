// 在课件的一页上找考点
import { test } from 'node:test';
import assert from 'node:assert/strict';

import { onSlide } from '../../kejian/web/app/components/slide-find.js';

// 一行一个字符串 → words.json 的样子，每个词宽 10、行高 10
const page = lines => lines.flatMap((l, i) => l.split(' ').map((w, k) => [k * 10, i * 20, k * 10 + 9, i * 20 + 10, w + ' ', i]));
const at = (words, boxes) => boxes.map(b => words.filter(w => w[0] >= b.x0 && w[2] <= b.x1 && w[1] >= b.y0 && w[3] <= b.y1).map(w => w[4].trim()).join(' '));

test('连字符、单复数、连写都算同一个词，同一行合成一条', () => {
  const w = page(['The Virtual Box program', 'Low-power networks save energy']);
  assert.deepEqual(at(w, onSlide(w, ['VirtualBox'])), ['Virtual Box']);
  assert.deepEqual(at(w, onSlide(w, ['low power network'])), ['Low-power networks']);
  assert.deepEqual(at(w, onSlide(w, ['Low-power network (LPN)'])), ['Low-power networks']);
});

test('整句找最长的一段；只有虚词或一个词相同不划', () => {
  const w = page(['A transition takes place at the midpoint', 'of the time']);
  assert.deepEqual(at(w, onSlide(w, [], ['The transition takes place in week five'])), ['transition takes place']);
  assert.deepEqual(onSlide(w, [], ['This is of the kind']), []);
  assert.deepEqual(onSlide(w, ['of the']), []);
});

test('都没有时用中文解析里的英文词；没有课件文字时返回空', () => {
  const w = page(['Hypervisor schedules guests']);
  assert.deepEqual(at(w, onSlide(w, ['nothing here'], [], '由 hypervisor 负责调度')), ['Hypervisor']);
  assert.deepEqual(onSlide([], ['x']), []);
  assert.deepEqual(onSlide(undefined, ['x']), []);
});
