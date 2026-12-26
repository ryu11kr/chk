/** GET — 체크첩 전용 Google Cloud OAuth 시작 (찰칵첩/낭독첩 표준 흐름) */
import { randomBytes } from "node:crypto";
import { getChkGoogleClientId } from "./_lib/chk-google-config.js";
import { getPublicOrigin } from "./_lib/request-origin.js";

function safeReturnPath(raw) {
  const s = String(raw || "").trim();
  if (!s.startsWith("/") || s.startsWith("//")) return "/";
  if (s.includes("..")) return "/";
  return s.slice(0, 512);
}

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "GET only" });
  }

  const clientId = getChkGoogleClientId();
  if (!clientId) {
    return res
      .status(503)
      .send("GOOGLE_CHK_CLIENT_ID 또는 cloud-sync.config.json 의 googleWebClientId 설정이 필요합니다.");
  }

  const origin = getPublicOrigin(req);
  const redirectUri = `${origin}/api/google-auth-callback`;
  const state = randomBytes(24).toString("hex");
  const returnPath = safeReturnPath(req.query?.return || req.query?.return_to);
  const secureCookie = origin.startsWith("https") ? "; Secure" : "";

  res.setHeader("Set-Cookie", [
    `chk_google_oauth_state=${state}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secureCookie}`,
    `chk_google_oauth_return=${encodeURIComponent(returnPath)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=600${secureCookie}`
  ]);
  res.setHeader("Cache-Control", "no-store");

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    state,
    access_type: "online",
    prompt: "select_account"
  });

  res.writeHead(302, { Location: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
  res.end();
}
