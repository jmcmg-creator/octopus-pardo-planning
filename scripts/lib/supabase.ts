import { createClient, SupabaseClient } from "@supabase/supabase-js";
import "dotenv/config";

let _client: SupabaseClient | null = null;

export function supabase(): SupabaseClient {
  if (_client) return _client;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    throw new Error(
      "Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env"
    );
  }
  _client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return _client;
}

export function ownerId(): string {
  const id = process.env.SUPABASE_OWNER_USER_ID;
  if (!id) {
    throw new Error(
      "Missing SUPABASE_OWNER_USER_ID in .env (UUID of the Supabase user that owns the data)"
    );
  }
  return id;
}
