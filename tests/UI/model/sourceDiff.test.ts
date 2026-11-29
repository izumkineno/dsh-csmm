import test from 'node:test'
import assert from 'node:assert/strict'
import { sourceDiffSummary } from '../../../src/UI/model/sourceDiff'

test('sourceDiffSummary counts a modified line as one add and one remove', () => {
  const before = 'a\nb\nc\n'
  const after = 'a\nB\nc\n'
  const diff = sourceDiffSummary(before, after)
  assert.equal(diff.added, 1)
  assert.equal(diff.removed, 1)
  assert.equal(diff.bytesBefore, Buffer.byteLength(before, 'utf8'))
  assert.equal(diff.bytesAfter, Buffer.byteLength(after, 'utf8'))
  assert.equal(diff.byteDelta, diff.bytesAfter - diff.bytesBefore)
})

test('sourceDiffSummary counts pure additions without removals', () => {
  const diff = sourceDiffSummary('a\n', 'a\nb\n')
  assert.equal(diff.added, 1)
  assert.equal(diff.removed, 0)
  assert.equal(diff.byteDelta, 2)
})

test('sourceDiffSummary counts pure deletions without additions', () => {
  const diff = sourceDiffSummary('a\nb\n', 'a\n')
  assert.equal(diff.added, 0)
  assert.equal(diff.removed, 1)
  assert.equal(diff.byteDelta, -2)
})

test('sourceDiffSummary treats CRLF and LF as the same lines but keeps byte sizes exact', () => {
  const diff = sourceDiffSummary('a\r\nb\r\n', 'a\nb\n')
  assert.equal(diff.added, 0)
  assert.equal(diff.removed, 0)
  assert.equal(diff.bytesBefore, 6)
  assert.equal(diff.bytesAfter, 4)
  assert.equal(diff.byteDelta, -2)
})

test('sourceDiffSummary handles empty files and Chinese byte counts', () => {
  const empty = sourceDiffSummary('', '')
  assert.deepEqual(empty, { added: 0, removed: 0, bytesBefore: 0, bytesAfter: 0, byteDelta: 0 })
  const chinese = sourceDiffSummary('', '技能')
  assert.equal(chinese.added, 1)
  assert.equal(chinese.bytesAfter, 6)
  assert.equal(chinese.byteDelta, 6)
})

test('sourceDiffSummary compares lines as a multiset', () => {
  const diff = sourceDiffSummary('a\na\nb\n', 'a\nb\nb\n')
  assert.equal(diff.added, 1)
  assert.equal(diff.removed, 1)
})
