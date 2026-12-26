/* 체크첩 — Google id_token -> Supabase session exchanger */
export const CHK_AUTH_SESSION_KEY = 'chk_auth_session_v1';

export async function finishChkGoogleOAuth({ supabaseUrl, supabaseAnonKey, idToken, googleAccessToken }) {
  const endpoint = `${String(supabaseUrl).replace(/\/+$/, '')}/auth/v1/token?grant_type=id_token`;
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      apikey: supabaseAnonKey,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      provider: 'google',
      id_token: idToken,
      access_token: googleAccessToken || undefined
    })
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data || !data.access_token) {
    const errMsg = data.error_description || data.msg || data.error || `HTTP ${res.status}`;
    throw new Error(errMsg);
  }

  const user = data.user || {};
  const meta = user.user_metadata || {};
  const session = {
    id: user.id || user.email || '',
    email: user.email || meta.email || '',
    name: meta.full_name || meta.name || '',
    accessToken: data.access_token,
    refreshToken: data.refresh_token || '',
    expiresAt: data.expires_at
      ? Number(data.expires_at) * 1000
      : Date.now() + (Number(data.expires_in) || 3600) * 1000,
    signedInAt: new Date().toISOString(),
    justSignedIn: true
  };

  window.localStorage.setItem(CHK_AUTH_SESSION_KEY, JSON.stringify(session));
  return session;
}
