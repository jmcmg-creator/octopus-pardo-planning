import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";

export const revalidate = 30;

export default async function SessionsPage({
  searchParams,
}: {
  searchParams: Promise<{ source?: string; q?: string }>;
}) {
  const sp = await searchParams;
  const sb = supabaseServer();
  let query = sb
    .from("claude_sessions")
    .select(
      "id, source, session_url, repo_full_name, branch, hostname, started_at, duration_seconds, message_count, tokens_input, tokens_output, status"
    )
    .order("started_at", { ascending: false, nullsFirst: false })
    .limit(200);

  if (sp.source && sp.source !== "all") query = query.eq("source", sp.source);
  if (sp.q) query = query.or(`repo_full_name.ilike.%${sp.q}%,branch.ilike.%${sp.q}%,id.ilike.%${sp.q}%`);

  const { data, error } = await query;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Sessions Claude</h1>
        <div className="flex gap-2 text-sm">
          {["all", "github", "local"].map((s) => (
            <Link
              key={s}
              href={`/sessions?source=${s}`}
              className={`rounded border px-2 py-1 ${
                (sp.source ?? "all") === s
                  ? "border-white"
                  : "border-neutral-800 text-neutral-400 hover:text-white"
              }`}
            >
              {s}
            </Link>
          ))}
        </div>
      </div>

      <form className="flex gap-2">
        <input
          name="q"
          defaultValue={sp.q ?? ""}
          placeholder="Cherche un repo, une branche, un session_id…"
          className="flex-1 rounded border border-neutral-800 bg-neutral-950 px-3 py-1.5 text-sm"
        />
        {sp.source && <input type="hidden" name="source" value={sp.source} />}
        <button className="rounded border border-neutral-800 px-3 py-1.5 text-sm hover:bg-neutral-900">
          Filtrer
        </button>
      </form>

      {error && (
        <p className="rounded border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">
          {error.message}
        </p>
      )}

      <div className="overflow-hidden rounded border border-neutral-800">
        <table className="w-full text-sm">
          <thead className="bg-neutral-900 text-left text-xs uppercase text-neutral-400">
            <tr>
              <th className="px-3 py-2">Date</th>
              <th className="px-3 py-2">Src</th>
              <th className="px-3 py-2">Repo / Host</th>
              <th className="px-3 py-2">Branche</th>
              <th className="px-3 py-2 text-right">Msgs</th>
              <th className="px-3 py-2 text-right">Tokens</th>
              <th className="px-3 py-2 text-right">Durée</th>
              <th className="px-3 py-2">Statut</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((s: any) => (
              <tr key={s.id} className="border-t border-neutral-800 hover:bg-neutral-900/50">
                <td className="px-3 py-2 text-neutral-400">
                  {s.started_at ? new Date(s.started_at).toLocaleString("fr-FR") : "—"}
                </td>
                <td className="px-3 py-2">
                  <span
                    className={`rounded px-1.5 py-0.5 text-xs ${
                      s.source === "github"
                        ? "bg-blue-900/40 text-blue-200"
                        : "bg-emerald-900/40 text-emerald-200"
                    }`}
                  >
                    {s.source}
                  </span>
                </td>
                <td className="px-3 py-2 font-mono text-xs">
                  <Link href={`/sessions/${s.id}`} className="hover:underline">
                    {s.repo_full_name || s.hostname || "—"}
                  </Link>
                </td>
                <td className="px-3 py-2 font-mono text-xs text-neutral-400">{s.branch ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{s.message_count ?? 0}</td>
                <td className="px-3 py-2 text-right tabular-nums text-neutral-400">
                  {(((s.tokens_input ?? 0) + (s.tokens_output ?? 0)) / 1000).toFixed(1)}k
                </td>
                <td className="px-3 py-2 text-right tabular-nums text-neutral-400">
                  {fmtDuration(s.duration_seconds)}
                </td>
                <td className="px-3 py-2 text-xs text-neutral-400">{s.status}</td>
              </tr>
            ))}
            {(data ?? []).length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-8 text-center text-neutral-500">
                  Aucune session.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function fmtDuration(s: number | null | undefined) {
  if (!s) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  return `${(s / 3600).toFixed(1)}h`;
}
