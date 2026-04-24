/**
 * Cron Vercel : déclenche le sync GitHub toutes les 6h.
 *
 * Sécurité : Vercel ajoute automatiquement le header `Authorization: Bearer <CRON_SECRET>`
 * si la variable CRON_SECRET est définie côté projet.
 */
import { NextResponse } from "next/server";
import { Octokit } from "@octokit/rest";
import { createClient } from "@supabase/supabase-js";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

const SESSION_RE = /https?:\/\/claude\.ai\/code\/(session_[A-Za-z0-9_-]+)/g;

export async function GET(req: Request) {
  const auth = req.headers.get("authorization");
  if (process.env.CRON_SECRET && auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY!;
  const ownerId = process.env.SUPABASE_OWNER_USER_ID!;
  const ghToken = process.env.GITHUB_TOKEN!;
  if (!url || !key || !ownerId || !ghToken) {
    return NextResponse.json({ error: "missing env vars" }, { status: 500 });
  }

  const sb = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const gh = new Octokit({ auth: ghToken });

  // 1) liste les repos
  const repos: any[] = [];
  let page = 1;
  while (true) {
    const { data } = await gh.repos.listForAuthenticatedUser({
      per_page: 100,
      page,
      sort: "pushed",
      affiliation: "owner,collaborator",
    });
    repos.push(...data);
    if (data.length < 100) break;
    page++;
  }

  // 2) upsert
  const repoRows = repos.map((r) => ({
    github_id: r.id,
    full_name: r.full_name,
    owner: r.owner.login,
    name: r.name,
    description: r.description,
    language: r.language,
    is_private: r.private,
    is_fork: r.fork,
    is_archived: r.archived,
    default_branch: r.default_branch,
    stars: r.stargazers_count ?? 0,
    forks: r.forks_count ?? 0,
    open_issues: r.open_issues_count ?? 0,
    url: r.html_url,
    homepage: r.homepage,
    topics: r.topics ?? [],
    created_at_gh: r.created_at,
    updated_at_gh: r.updated_at,
    pushed_at: r.pushed_at,
    user_id: ownerId,
  }));
  await sb.from("repos").upsert(repoRows, { onConflict: "full_name" });

  // 3) scan commits/PRs récents (mode léger, pour rester sous le timeout)
  let sessionsTouched = 0;
  for (const r of repos.filter((x) => !x.fork && !x.archived).slice(0, 30)) {
    try {
      const { data: commits } = await gh.repos.listCommits({
        owner: r.owner.login,
        repo: r.name,
        per_page: 50,
      });
      for (const c of commits) {
        const ids = [...(c.commit.message ?? "").matchAll(SESSION_RE)].map((m) => m[1]);
        for (const sid of ids) {
          await sb.from("claude_sessions").upsert(
            {
              id: sid,
              source: "github",
              session_url: `https://claude.ai/code/${sid}`,
              repo_full_name: r.full_name,
              started_at: c.commit.author?.date,
              ended_at: c.commit.author?.date,
              initial_user_prompt: (c.commit.message ?? "").slice(0, 4000),
              status: "completed",
              user_id: ownerId,
            },
            { onConflict: "id" }
          );
          await sb.from("claude_session_commits").upsert(
            {
              session_id: sid,
              sha: c.sha,
              repo_full_name: r.full_name,
              message: c.commit.message,
              author_name: c.commit.author?.name,
              author_email: c.commit.author?.email,
              committed_at: c.commit.author?.date,
              url: c.html_url,
              user_id: ownerId,
            },
            { onConflict: "session_id,sha" }
          );
          sessionsTouched++;
        }
      }
    } catch {
      // ignore per-repo errors
    }
  }

  return NextResponse.json({
    ok: true,
    repos: repoRows.length,
    sessions_touched: sessionsTouched,
    at: new Date().toISOString(),
  });
}
