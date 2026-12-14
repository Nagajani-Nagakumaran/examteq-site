import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createMembershipLookup } from '../js/services/membership.mjs';

test('membership lookup requests only the current user approval row and rejects missing or mismatched results', async () => {
  let result = { data: { user_id: 'member-a' }, error: null };
  const client = { from(table) {
    assert.equal(table, 'approved_members');
    return { select(columns) {
      assert.equal(columns, 'user_id');
      return { eq(column, value) {
        assert.equal(column, 'user_id'); assert.equal(value, 'member-a');
        return { maybeSingle: async () => result };
      } };
    } };
  } };
  const lookup = createMembershipLookup(client);
  assert.equal(await lookup('member-a'), true);
  result = { data: null, error: null };
  assert.equal(await lookup('member-a'), false);
  result = { data: { user_id: 'other-member' }, error: null };
  assert.equal(await lookup('member-a'), false);
  result = { data: { user_id: 'member-a' }, error: { message: 'provider details' } };
  await assert.rejects(lookup('member-a'), /^Error: Membership lookup failed$/);
});

test('membership dashboard does not contain public download placeholders or external video embeds', () => {
  const html = readFileSync(new URL('../members.html', import.meta.url), 'utf8');
  assert.doesNotMatch(html, /\/downloads\/|<iframe\b|YOUR_VIDEO_ID/i);
  assert.match(html, /id="content"[^>]*\bhidden\b/);
});
