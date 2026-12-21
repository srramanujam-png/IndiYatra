// A guest's quizzes follow them into the account they sign in to (SQL: 20261221000100_guest_handoff.sql).
// Before signing in, the guest session gets a one-time code, kept on this phone; after signing in, the app hands it in.
// Nothing here may ever block or break a sign-in: every failure is swallowed.
const KEY = "indiyatra_guest_handoff";
const MAX_AGE = 24 * 60 * 60 * 1000;   // the code's life on the server
const WAIT = 4000;                     // slow network: sign in anyway

export function readHandoff(storage, now = Date.now()) {
  try {
    const v = JSON.parse(storage.getItem(KEY) || "null");
    return v?.code && now - v.at < MAX_AGE ? v : null;
  } catch { return null; }
}
export function dropHandoff(storage) { try { storage.removeItem(KEY); } catch { /* ignore */ } }

/** Call while still a guest, right before signing in. */
export async function prepareHandoff(client, storage, wait = WAIT) {
  try {
    const { data: { session } } = await client.auth.getSession();
    if (!session?.user?.is_anonymous) return;
    const guestId = session.user.id;
    const save = Promise.resolve(client.rpc("create_guest_handoff")).then(({ data }) => {
      if (data) storage.setItem(KEY, JSON.stringify({ code: data, guestId, at: Date.now() }));
    }).catch(() => {});
    await Promise.race([save, new Promise((r) => setTimeout(r, wait))]);
  } catch { /* sign in anyway */ }
}

/** Call once signed in. Returns { status, quizzes } when a code was handed in, else null. Kept for a later try if the network fails. */
export async function claimHandoff(client, storage, userId) {
  const h = readHandoff(storage);
  if (!h) { dropHandoff(storage); return null; }
  if (h.guestId === userId) { dropHandoff(storage); return null; }   // the guest account itself became this account
  try {
    const { data, error } = await client.rpc("claim_guest_progress", { p_code: h.code });
    if (error || !data) return null;
    dropHandoff(storage);
    return data;
  } catch { return null; }
}
