// Used only by the Cloudflare functions in ../functions (kept outside that folder so it is not a route).
// Shared by the /api functions: only signed-in QuizHosts may use them (checked with Supabase itself),
// so the picture fetcher can't be used as an open proxy.
export async function requireQuizHost(request, env) {
  const auth = request.headers.get("Authorization") || "";
  if (!/^Bearer \S+/.test(auth)) return false;
  const url = env.VITE_SUPABASE_URL, key = env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return false;
  const res = await fetch(`${url}/rest/v1/rpc/live_is_quiz_host`, {
    method: "POST",
    headers: { apikey: key, Authorization: auth, "Content-Type": "application/json" },
    body: "{}",
  });
  if (!res.ok) return false;
  return (await res.json()) === true;
}

export function json(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
