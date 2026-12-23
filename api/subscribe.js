// Vercel serverless: email subscription for daily reminders
// Persistence: Supabase (Postgres) via PostgREST when configured.
//   - Requires SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY
//   - Upserts into public.subscribers on `email` (dedupes repeat signups)
// Fallback: when Supabase is not configured, keeps the original
// log + ok behaviour so the frontend never breaks before keys are wired.
export default async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed" });
  const { email, lang } = req.body || {};
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return res.status(400).json({ error: "invalid email" });

  const normalizedEmail = String(email).trim().toLowerCase();
  const normalizedLang = lang === "zh" ? "zh" : "en";
  const createdAt = new Date().toISOString();

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.log(`[subscribe] (no Supabase configured, log-only) ${normalizedEmail} (${normalizedLang})`);
    return res.status(200).json({ ok: true, note: "stored (log-only, Supabase not configured)" });
  }

  try {
    const base = supabaseUrl.replace(/\/+$/, "");
    const r = await fetch(`${base}/rest/v1/subscribers`, {
      method: "POST",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
        "Content-Type": "application/json",
        // Upsert on the unique `email` column instead of erroring on duplicates.
        Prefer: "resolution=merge-duplicates,return=minimal",
      },
      body: JSON.stringify([
        { email: normalizedEmail, lang: normalizedLang, created_at: createdAt },
      ]),
    });

    if (!r.ok) {
      const detail = await r.text().catch(() => "");
      console.error(`[subscribe] Supabase upsert failed ${r.status}: ${detail.slice(0, 300)}`);
      // Do not break the frontend on a storage hiccup: log + ok, same as fallback.
      console.log(`[subscribe] (fallback log) ${normalizedEmail} (${normalizedLang})`);
      return res.status(200).json({ ok: true, note: "stored (log fallback)" });
    }

    return res.status(200).json({ ok: true, note: "stored" });
  } catch (e) {
    console.error(`[subscribe] Supabase request error: ${String(e).slice(0, 200)}`);
    console.log(`[subscribe] (fallback log) ${normalizedEmail} (${normalizedLang})`);
    return res.status(200).json({ ok: true, note: "stored (log fallback)" });
  }
}
