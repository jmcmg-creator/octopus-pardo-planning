import Link from "next/link";
import { supabaseServer } from "@/lib/supabase";

export const revalidate = 60;

async function fetchStats() {
  const sb = supabaseServer();
  const [repos, sessions, commits, prs, machines] = await Promise.all([
    sb.from("repos").select("id", { count: "exact", head: true }),
    sb.from("claude_sessions").select("id, source, tokens_input, tokens_output"),
    sb.from("claude_session_commits").select("sha", { count: "exact", head: true }),
    sb.from("claude_session_prs").select("pr_number", { count: "exact", head: true }),
    sb.from("machines").select("hostname"),
  ]);
  const sList = sessions.data ?? [];
  const tokens = sList.reduce(
    (acc, s: any) => acc + (s.tokens_input ?? 0) + (s.tokens_output ?? 0),
    0
  );
  return {
    repos: repos.count ?? 0,
    sessions: sList.length,
    sessionsLocal: sList.filter((s: any) => s.source === "local").length,
    sessionsGithub: sList.filter((s: any) => s.source === "github").length,
    commits: commits.count ?? 0,
    prs: prs.count ?? 0,
    machines: machines.data?.length ?? 0,
    tokens,
  };
}

async function fetchRecent() {
  const sb = supabaseServer();
  const { data } = await sb
    .from("claude_sessions")
    .select("id, source, repo_full_name, branch, started_at, hostname, message_count")
    .order("started_at", { ascending: false, nullsFirst: false })
    .limit(8);
  return data ?? [];
}

export default async function Home() {
  let stats: Awaited<ReturnType<typeof fetchStats>> | null = null;
  let recent: Awaited<ReturnType<typeof fetchRecent>> = [];
  let error: string | null = null;
  try {
    [stats, recent] = await Promise.all([fetchStats(), fetchRecent()]);
  } catch (e: any) {
    error = e?.message ?? "Erreur Supabase";
  }

  if (error) {
    return (
      <div className="rounded border border-red-900 bg-red-950/40 p-4 text-sm">
        <p className="font-bold text-red-300">Connexion Supabase impossible</p>
        <p className="mt-1 text-red-200/80">{error}</p>
        <p className="mt-2 text-neutral-400">
          Vérifie <code className="rounded bg-neutral-800 px-1">NEXT_PUBLIC_SUPABASE_URL</code>{" "}
          et <code className="rounded bg-neutral-800 px-1">SUPABASE_SERVICE_ROLE_KEY</code>{" "}
          (ou anon key) dans tes variables d'environnement.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <section>
        <h1 className="text-2xl font-bold">Vue d'ensemble</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Données agrégées depuis GitHub et tes sessions Claude locales.
        </p>
      </section>

      <section className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Repos" value={stats!.repos} href="/repos" />
        <Stat
          label="Sessions Claude"
          value={stats!.sessions}
          sub={`${stats!.sessionsGithub} cowork · ${stats!.sessionsLocal} local`}
          href="/sessions"
        />
        <Stat label="Commits Claude" value={stats!.commits} />
        <Stat label="PRs Claude" value={stats!.prs} />
        <Stat label="Machines" value={stats!.machines} />
        <Stat
          label="Tokens cumulés"
          value={(stats!.tokens / 1_000_000).toFixed(2) + "M"}
        />
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold">Sessions récentes</h2>
          <Link href="/sessions" className="text-sm text-neutral-400 hover:text-white">
            Tout voir →
          </Link>
        </div>
        <div className="overflow-hidden rounded border border-neutral-800">
          <table className="w-full text-sm">
            <thead className="bg-neutral-900 text-left text-xs uppercase text-neutral-400">
              <tr>
                <th className="px-3 py-2">Date</th>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">Repo / Machine</th>
                <th className="px-3 py-2">Branche</th>
                <th className="px-3 py-2 text-right">Msgs</th>
              </tr>
            </thead>
            <tbody>
              {recent.map((s: any) => (
                <tr key={s.id} className="border-t border-neutral-800">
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
                    {s.repo_full_name || s.hostname || "—"}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs text-neutral-400">
                    {s.branch ?? "—"}
                  </td>
                  <td className="px-3 py-2 text-right">
                    <Link
                      href={`/sessions/${s.id}`}
                      className="text-neutral-300 hover:text-white"
                    >
                      {s.message_count ?? 0}
                    </Link>
                  </td>
                </tr>
              ))}
              {recent.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-3 py-8 text-center text-neutral-500">
                    Aucune session encore. Lance{" "}
                    <code className="rounded bg-neutral-800 px-1">npm run sync:all</code>.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

function Stat({
  label,
  value,
  sub,
  href,
}: {
  label: string;
  value: string | number;
  sub?: string;
  href?: string;
}) {
  const inner = (
    <div className="rounded border border-neutral-800 bg-neutral-950 p-4">
      <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
      {sub && <div className="mt-1 text-xs text-neutral-500">{sub}</div>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}
