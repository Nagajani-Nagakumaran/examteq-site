import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './site-config.mjs';

const GROUPS = new Map([
  ['year-3-english', 'Year 3 — English'], ['year-3-maths', 'Year 3 — Maths'],
  ['year-4-english', 'Year 4 — English'], ['year-4-maths', 'Year 4 — Maths'],
  ['year-5-english', 'Year 5 — English'], ['year-5-maths', 'Year 5 — Maths'],
  ['year-5-paper-class', 'Year 5 — Paper Class'],
  ['year-6-english', 'Year 6 — English'], ['year-6-maths', 'Year 6 — Maths'],
]);
const validName = name => typeof name === 'string' && /^[^/\\\x00-\x1f\x7f]+\.pdf$/i.test(name) && name.trim() === name;
const PAGE_SIZE = 100;
export function createResourceService(client, currentMember, nonce = () => crypto.randomUUID(), fetcher = globalThis.fetch) {
  const bucket = client.storage.from('member-resources');
  async function allocations(userId) {
    const member = await currentMember();
    if (!userId || member.status !== 'verified' || member.id !== userId) throw Error('Resource access denied');
    const { data, error } = await client.from('member_resource_groups').select('user_id,resource_group').eq('user_id', userId);
    if (error || !Array.isArray(data)) throw Error('Resource access unavailable');
    return [...new Set(data.filter(row => row.user_id === userId && GROUPS.has(row.resource_group)).map(row => row.resource_group))].sort();
  }
  return {
    async list(userId) {
      const groups = await allocations(userId);
      return Promise.all(groups.map(async group => {
        const files = [];
        // Bounded paging: fail visibly instead of silently dropping files.
        for (let offset = 0; offset < 10000; offset += PAGE_SIZE) {
          const { data, error } = await bucket.list(group, { limit: PAGE_SIZE, offset, sortBy: { column: 'name', order: 'asc' } });
          if (error || !Array.isArray(data)) throw Error('Resource list unavailable');
          for (const file of data) if (file?.id && validName(file.name) && !files.includes(file.name)) files.push(file.name);
          if (data.length < PAGE_SIZE) return { group, label: GROUPS.get(group), files };
        }
        throw Error('Resource list exceeds supported size');
      }));
    },
    async download(userId, group, name) {
      if (!GROUPS.has(group) || !validName(name) || !(await allocations(userId)).includes(group)) throw Error('Resource access denied');
      // Recheck permissions on every download. Avoid browser cache and reuse of
      // a previously cached authenticated response; RLS remains authoritative.
      const { data: sessionData, error: sessionError } = await client.auth.getSession();
      const session = sessionData?.session;
      if (sessionError || session?.user?.id !== userId || !session.access_token) throw Error('Resource access denied');
      // Use the explicit private-object endpoint rather than the SDK's legacy route.
      const url = new URL(`${SUPABASE_URL}/storage/v1/object/authenticated/member-resources/${encodeURIComponent(group)}/${encodeURIComponent(name)}`);
      url.searchParams.set('cacheNonce', nonce());
      const response = await fetcher(url.href, {
        method: 'GET', cache: 'no-store', redirect: 'error', credentials: 'omit',
        headers: { apikey: SUPABASE_PUBLISHABLE_KEY, Authorization: `Bearer ${session.access_token}` },
      });
      if (!response.ok) throw Error('Resource download unavailable');
      const data = await response.blob();
      if (!(data instanceof Blob) || data.size === 0 || data.type !== 'application/pdf') throw Error('Resource download unavailable');
      return data;
    },
  };
}
