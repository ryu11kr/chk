/** GET — Google code -> id_token -> Supabase grant_type=id_token 세션 교환 */
import {
  getChkGoogleClientId,
  getChkGoogleClientSecret,
  getSupabasePublicEnv
} from "./_lib/chk-google-config.js";
import { getPublicOrigin, parseCookies } from "./_lib/request-origin.js";

export default async function handler(req, res) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "GET only" });
  }

  res.setHeader("Cache-Control", "no-store");

  const err = typeof req.query?.error === "string" ? req.query.error : "";
  if (err) {
    return res
      .status(400)
      .send(`Google 로그인이 취소되었거나 실패했습니다. (${err}) <a href="/">돌아가기</a>`);
  }

  const code = typeof req.query?.code === "string" ? req.query.code : "";
  const state = typeof req.query?.state === "string" ? req.query.state : "";
  const cookies = parseCookies(req);
  const expectedState = cookies.chk_google_oauth_state || "";

  const origin = getPublicOrigin(req);
  const secureClear = origin.startsWith("https") ? "; Secure" : "";
  const returnRaw = String(cookies.chk_google_oauth_return || "/").trim();
  let returnPath = "/";
  if (returnRaw.startsWith("/") && !returnRaw.startsWith("//") && !returnRaw.includes("..")) {
    returnPath = returnRaw.slice(0, 512);
  }

  res.setHeader("Set-Cookie", [
    `chk_google_oauth_state=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureClear}`,
    `chk_google_oauth_return=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secureClear}`
  ]);

  if (!code || !state || !expectedState || state !== expectedState) {
    return res.status(400).send('로그인 상태가 올바르지 않습니다. <a href="/">다시 시도</a>');
  }

  const clientId = getChkGoogleClientId();
  const clientSecret = getChkGoogleClientSecret();
  const { url: supabaseUrl, anonKey: supabaseAnonKey } = getSupabasePublicEnv();

  if (!clientId || !clientSecret) {
    return res.status(503).send("서버에 GOOGLE_CHK_CLIENT_ID / GOOGLE_CHK_CLIENT_SECRET 설정이 필요합니다.");
  }
  if (!supabaseUrl || !supabaseAnonKey) {
    return res.status(503).send("SUPABASE_URL / SUPABASE_ANON_KEY 환경 변수를 확인해 주세요.");
  }

  const redirectUri = `${origin}/api/google-auth-callback`;
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: "authorization_code"
    })
  });

  const tokenJson = await tokenRes.json();
  const idToken = tokenJson?.id_token;
  const googleAccessToken = typeof tokenJson?.access_token === "string" ? tokenJson.access_token : "";

  if (!idToken) {
    console.error("chk google token exchange failed", tokenJson);
    return res.status(502).send("Google 토큰 교환에 실패했습니다. Redirect URI 설정을 확인해 주세요.");
  }

  const safeIdToken = JSON.stringify(idToken);
  const safeGoogleAccess = JSON.stringify(googleAccessToken);
  const safeUrl = JSON.stringify(supabaseUrl);
  const safeAnon = JSON.stringify(supabaseAnonKey);

  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.end(`<!DOCTYPE html>
<html lang="ko">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>체크첩 로그인</title>
  </head>
  <body style="font-family:system-ui,-apple-system,sans-serif;background:#F7FAF5;color:#181D19;padding:2rem 1rem;text-align:center;">
    <p id="status">로그인을 마치는 중입니다...</p>
    <script type="module">
      function showFail(msg) {
        document.body.innerHTML =
          '<p style="line-height:1.6;">' + msg + '</p>' +
          '<p><a href="/" style="color:#005232;font-weight:600;">체크첩으로 돌아가기</a></p>';
      }
      const failTimer = setTimeout(() => {
        showFail("로그인 처리가 지연되고 있습니다. 네트워크를 확인한 뒤 다시 시도해 주세요.");
      }, 28000);
      try {
        const { finishChkGoogleOAuth } = await import("/js/chk-google-oauth-finish.js");
        await finishChkGoogleOAuth({
          supabaseUrl: ${safeUrl},
          supabaseAnonKey: ${safeAnon},
          idToken: ${safeIdToken},
          googleAccessToken: ${safeGoogleAccess}
        });
        clearTimeout(failTimer);
        location.replace(${JSON.stringify(returnPath)});
      } catch (err) {
        clearTimeout(failTimer);
        showFail("로그인 실패: " + (err && err.message ? err.message : String(err)));
      }
    </script>
  </body>
</html>`);
}
