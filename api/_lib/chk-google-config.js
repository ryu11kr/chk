import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

function readCloudConfig() {
  try {
    const p = resolve(process.cwd(), "cloud-sync.config.json");
    if (!existsSync(p)) return {};
    return JSON.parse(readFileSync(p, "utf8")) || {};
  } catch {
    return {};
  }
}

export function getChkGoogleClientId() {
  if (process.env.GOOGLE_CHK_CLIENT_ID) return process.env.GOOGLE_CHK_CLIENT_ID.trim();
  if (process.env.GOOGLE_CLIENT_ID) return process.env.GOOGLE_CLIENT_ID.trim();
  const cfg = readCloudConfig();
  return String(cfg.googleWebClientId || "").trim();
}

export function getChkGoogleClientSecret() {
  if (process.env.GOOGLE_CHK_CLIENT_SECRET) return process.env.GOOGLE_CHK_CLIENT_SECRET.trim();
  if (process.env.GOOGLE_CLIENT_SECRET) return process.env.GOOGLE_CLIENT_SECRET.trim();
  return "";
}

export function getSupabasePublicEnv() {
  const cfg = readCloudConfig();
  const url = String(process.env.SUPABASE_URL || cfg.supabaseUrl || "").trim().replace(/\/+$/, "");
  const anonKey = String(process.env.SUPABASE_ANON_KEY || cfg.supabaseAnonKey || "").trim();
  return { url, anonKey };
}
