import { supabaseServer } from "@/lib/supabase";

export const revalidate = 60;

export default async function ReposPage() {
  const sb = supabaseServer();
  const { data, error } = await sb
    .from("repos_summary")
    .select("*")
    .order("pushed_at", { ascending: false, nullsFirst: false });

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Repos GitHub</h1>
      {error && (
        <p className="rounded border border-red-900 bg-red-950/40 p-3 text-sm text-red-200">
          {error.message}
        </p>
      )}
      <div className="overflow-hidden rounded border border-neutral-800">
        <table className="w-full text-sm">
          <thead className="bg-neutral-900 text-left text-xs uppercase text-neutral-400">
            <tr>
              <th className="px-3 py-2">Repo</th>
              <th className="px-3 py-2">Lang</th>
              <th className="px-3 py-2 text-right">★</th>
              <th className="px-3 py-2 text-right">Sessions</th>
              <th className="px-3 py-2">Dernier push</th>
              <th className="px-3 py-2">Privé</th>
            </tr>
          </thead>
          <tbody>
            {(data ?? []).map((r: any) => (
              <tr key={r.id} className="border-t border-neutral-800 hover:bg-neutral-900/50">
                <td className="px-3 py-2">
                  <a href={r.url} target="_blank" className="font-mono text-xs hover:underline">
                    {r.full_name}
                  </a>
                  {r.description && (
                    <div className="text-xs text-neutral-500">{r.description}</div>
                  )}
                </td>
                <td className="px-3 py-2 text-xs text-neutral-400">{r.language ?? "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums text-neutral-400">{r.stars}</td>
                <td className="px-3 py-2 text-right tabular-nums">{r.sessions_count ?? 0}</td>
                <td className="px-3 py-2 text-xs text-neutral-400">
                  {r.pushed_at ? new Date(r.pushed_at).toLocaleDateString("fr-FR") : "—"}
                </td>
                <td className="px-3 py-2 text-xs text-neutral-400">
                  {r.is_private ? "🔒" : "🌐"}
                </td>
              </tr>
            ))}
            {(data ?? []).length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-neutral-500">
                  Aucun repo. Lance{" "}
                  <code className="rounded bg-neutral-800 px-1">npm run sync:github</code>.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
