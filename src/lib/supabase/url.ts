export function normalizeSupabaseUrl(value: string): string {
  const trimmed = value.trim();

  if (!trimmed) {
    throw new Error("Supabase URL cannot be empty.");
  }

  let url: URL;

  try {
    url = new URL(trimmed);
  } catch {
    throw new Error("Supabase URL must be a valid HTTP(S) URL.");
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Supabase URL must use HTTP or HTTPS.");
  }

  if (url.search || url.hash) {
    throw new Error("Supabase URL cannot contain query or hash parameters.");
  }

  const path = url.pathname.replace(/\/+$/, "");

  if (path && path !== "/rest/v1") {
    throw new Error(
      "Supabase URL must be the base project URL or end with /rest/v1.",
    );
  }

  url.pathname = "";
  url.search = "";
  url.hash = "";

  return url.toString().replace(/\/$/, "");
}
