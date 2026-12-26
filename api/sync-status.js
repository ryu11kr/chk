/** GET /api/sync-status (and ?oauth=1 diagnostic) */
import { getChkGoogleClientId, getChkGoogleClientSecret, getSupabasePublicEnv } from "./_lib/chk-google-config.js";
import { getPublicOrigin } from "./_lib/request-origin.js";

export default async function handler(req, res) {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Cache-Control", "no-store");

  if (req.method === "OPTIONS") {
    return res.status(204).end();
  }
  if (req.method !== "GET") {
    return res.status(405).json({ error: "GET only" });
  }

  const origin = getPublicOrigin(req);
  const redirectUri = `${origin}/api/google-auth-callback`;
  const clientId = getChkGoogleClientId();
  const hasSecret = Boolean(getChkGoogleClientSecret());

  if (String(req.query?.oauth || "").trim() === "1") {
    return res.status(200).json({
      origin,
      redirectUri,
      clientId: clientId || null,
      hasClientId: Boolean(clientId),
      hasClientSecret: hasSecret
    });
  }

  const { url: supabaseUrl, anonKey: supabaseAnonKey } = getSupabasePublicEnv();
  const urlValid = /^https:\/\/[^/]+/.test(supabaseUrl);
  const configured = Boolean(urlValid && supabaseAnonKey && clientId && hasSecret);

  return res.status(200).json({
    configured,
    supabaseUrl: urlValid ? supabaseUrl : null,
    supabaseAnonKey: supabaseAnonKey || null,
    hasUrl: Boolean(supabaseUrl),
    hasAnonKey: Boolean(supabaseAnonKey),
    hasGoogleClientId: Boolean(clientId),
    hasGoogleClientSecret: hasSecret,
    redirectUri
  });
}
