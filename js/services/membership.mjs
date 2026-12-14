// The database policy permits reading only the signed-in user's approval row.
// An absent row is a denial, never an implicit approval.
export function createMembershipLookup(client) {
  return async userId => {
    const { data, error } = await client.from('approved_members')
      .select('user_id').eq('user_id', userId).maybeSingle();
    if (error) throw new Error('Membership lookup failed');
    return data?.user_id === userId;
  };
}
