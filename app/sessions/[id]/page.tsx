import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase";

export const revalidate = 30;

export default async function SessionDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const sb = supabaseServer();
  const { data: session } = await sb
    .from("claude_sessions")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!session) notFound();

  const [{ data: commits }, { data: prs }, { data: messages }] = await Promise.all([
    sb
      .from("claude_session_commits")
      .select("*")
      .eq("session_id", id)
      .order("committed_at", { ascending: true }),
    sb
      .from("claude_session_prs")
      .select("*")
      .eq("session_id", id)
      .order("updated_at_gh", { ascending: false }),
    sb
      .from("claude_session_messages")
      .select("seq, role, content, tool_name, ts")
      .eq("session_id", id)
      .order("seq", { ascending: true })
      .limit(500),
  ]);

  return (
    <div className="space-y-6">
      <Link href="/sessions" className="text-sm text-neutral-400 hover:text-white">
        ← Toutes les sessions
      </Link>

      <header className="space-y-1">
        <div className="flex items-center gap-2">
          <span
            className={`rounded px-1.5 py-0.5 text-xs ${
              session.source === "github"
                ? "bg-blue-900/40 text-blue-200"
                : "bg-emerald-900/40 text-emerald-200"
            }`}
          >
            {session.source}
          </span>
          <h1 className="font-mono text-lg">{session.id}</h1>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-neutral-400">
          {session.repo_full_name && <span>📦 {session.repo_full_name}</span>}
          {session.branch && <span>🌿 {session.branch}</span>}
          {session.hostname && <span>💻 {session.hostname}</span>}
          {session.cwd && <span className="font-mono text-xs">{session.cwd}</span>}
          {session.session_url && (
            <a href={session.session_url} target="_blank" className="text-blue-300 hover:underline">
              ouvrir sur claude.ai ↗
            </a>
          )}
        </div>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Mini label="Messages" value={session.message_count} />
        <Mini label="Tool uses" value={session.tool_use_count} />
        <Mini
          label="Tokens"
          value={(((session.tokens_input ?? 0) + (session.tokens_output ?? 0)) / 1000).toFixed(1) + "k"}
        />
        <Mini label="Durée" value={fmtDuration(session.duration_seconds)} />
      </section>

      {session.initial_user_prompt && (
        <section>
          <h2 className="mb-2 text-sm uppercase tracking-wide text-neutral-500">
            Prompt initial
          </h2>
          <pre className="overflow-x-auto rounded border border-neutral-800 bg-neutral-950 p-3 text-xs whitespace-pre-wrap">
            {session.initial_user_prompt}
          </pre>
        </section>
      )}

      {(commits?.length ?? 0) > 0 && (
        <section>
          <h2 className="mb-2 text-sm uppercase tracking-wide text-neutral-500">
            Commits ({commits!.length})
          </h2>
          <ul className="divide-y divide-neutral-800 rounded border border-neutral-800">
            {commits!.map((c: any) => (
              <li key={c.sha} className="flex items-start gap-3 px-3 py-2 text-sm">
                <a
                  href={c.url}
                  target="_blank"
                  className="font-mono text-xs text-blue-300 hover:underline"
                >
                  {c.sha.slice(0, 7)}
                </a>
                <div className="flex-1">
                  <div className="line-clamp-2">{c.message?.split("\n")[0]}</div>
                  <div className="text-xs text-neutral-500">
                    {c.author_name} · {new Date(c.committed_at).toLocaleString("fr-FR")}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(prs?.length ?? 0) > 0 && (
        <section>
          <h2 className="mb-2 text-sm uppercase tracking-wide text-neutral-500">
            Pull requests
          </h2>
          <ul className="space-y-1">
            {prs!.map((pr: any) => (
              <li key={pr.id} className="rounded border border-neutral-800 p-3 text-sm">
                <a href={pr.url} target="_blank" className="font-medium hover:underline">
                  #{pr.pr_number} — {pr.title}
                </a>
                <div className="mt-1 text-xs text-neutral-500">
                  {pr.merged ? "merged" : pr.state} · {pr.repo_full_name}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {(messages?.length ?? 0) > 0 && (
        <section>
          <h2 className="mb-2 text-sm uppercase tracking-wide text-neutral-500">
            Transcript ({messages!.length} messages)
          </h2>
          <ol className="space-y-2">
            {messages!.map((m: any) => (
              <li
                key={m.seq}
                className="rounded border border-neutral-800 bg-neutral-950 p-3 text-sm"
              >
                <div className="mb-1 flex items-center justify-between text-xs text-neutral-500">
                  <span className="font-bold uppercase">
                    {m.role}
                    {m.tool_name && (
                      <span className="ml-2 font-normal text-neutral-400">→ {m.tool_name}</span>
                    )}
                  </span>
                  {m.ts && <span>{new Date(m.ts).toLocaleString("fr-FR")}</span>}
                </div>
                <pre className="whitespace-pre-wrap break-words text-xs">{m.content}</pre>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: any }) {
  return (
    <div className="rounded border border-neutral-800 bg-neutral-950 p-3">
      <div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div>
      <div className="mt-1 text-lg font-bold">{value ?? "—"}</div>
    </div>
  );
}

function fmtDuration(s: number | null | undefined) {
  if (!s) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.round(s / 60)}m`;
  return `${(s / 3600).toFixed(1)}h`;
}
