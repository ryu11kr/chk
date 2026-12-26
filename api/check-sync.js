/** GET · POST upsert | delete_all — 체크첩 사용자별 설정·카테고리·항목·달력 데이터 클라우드 동기화 */
import { getSupabasePublicEnv } from "./_lib/chk-google-config.js";

function cors(res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
  res.setHeader("Cache-Control", "no-store");
}

function normalizeEmail(raw) {
  const s = String(raw || "").trim().toLowerCase();
  if (!s || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return null;
  return s;
}

function parseBody(req) {
  if (Buffer.isBuffer(req.body)) {
    try { return JSON.parse(req.body.toString("utf8")); } catch { return null; }
  }
  if (req.body && typeof req.body === "object") return req.body;
  if (typeof req.body === "string" && req.body.trim()) {
    try { return JSON.parse(req.body); } catch { return null; }
  }
  return null;
}

async function verifyBearerUser(req, supabaseUrl, anonKey) {
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const r = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: anonKey, Authorization: `Bearer ${token}` }
  });
  if (!r.ok) return null;
  const user = await r.json();
  return user && user.email ? { user, token } : null;
}

async function restFetch(supabaseUrl, anonKey, token, path, options = {}) {
  return fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...options,
    headers: {
      apikey: anonKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
}

export default async function handler(req, res) {
  cors(res);
  if (req.method === "OPTIONS") return res.status(204).end();

  const { url: supabaseUrl, anonKey } = getSupabasePublicEnv();
  if (!supabaseUrl || !anonKey) {
    return res.status(503).json({ error: "server_not_configured" });
  }

  const verified = await verifyBearerUser(req, supabaseUrl, anonKey);
  if (!verified) {
    return res.status(401).json({ error: "login_required" });
  }

  const myEmail = normalizeEmail(verified.user.email);
  if (!myEmail) return res.status(401).json({ error: "invalid_user_email" });

  if (req.method === "GET") {
    const r = await restFetch(
      supabaseUrl,
      anonKey,
      verified.token,
      `user_checklists?owner_email=eq.${encodeURIComponent(myEmail)}&select=state_json,updated_at`
    );
    if (!r.ok) return res.status(502).json({ error: "fetch_failed" });
    const rows = await r.json().catch(() => []);
    const row = Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
    return res.status(200).json({
      ok: true,
      state: row && row.state_json ? row.state_json : null,
      updatedAt: row && row.updated_at ? row.updated_at : null
    });
  }

  if (req.method === "POST") {
    const body = parseBody(req);
    const action = body && body.action ? String(body.action) : "";

    if (action === "upsert") {
      const stateJson = body && body.state && typeof body.state === "object" ? body.state : null;
      if (!stateJson) return res.status(400).json({ error: "missing_state" });
      const parsedMs = typeof stateJson.updatedAt === "number" ? stateJson.updatedAt : Date.parse(stateJson.updatedAt || "");
      const updatedMs = Number.isFinite(parsedMs) && parsedMs > 0 ? parsedMs : Date.now();
      const row = {
        owner_email: myEmail,
        state_json: stateJson,
        updated_at: new Date(updatedMs).toISOString()
      };
      const r = await restFetch(
        supabaseUrl,
        anonKey,
        verified.token,
        "user_checklists?on_conflict=owner_email",
        {
          method: "POST",
          headers: { Prefer: "resolution=merge-duplicates,return=representation" },
          body: JSON.stringify(row)
        }
      );
      if (!r.ok) return res.status(502).json({ error: "upsert_failed" });
      return res.status(200).json({ ok: true, updatedAt: row.updated_at });
    }

    if (action === "delete_all") {
      const r = await restFetch(
        supabaseUrl,
        anonKey,
        verified.token,
        `user_checklists?owner_email=eq.${encodeURIComponent(myEmail)}`,
        { method: "DELETE" }
      );
      if (!r.ok) return res.status(502).json({ error: "delete_failed" });
      return res.status(200).json({ ok: true });
    }

    return res.status(400).json({ error: "invalid_action" });
  }

  return res.status(405).json({ error: "method_not_allowed" });
}
