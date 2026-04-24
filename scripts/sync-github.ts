/**
 * Scan tous les repos GitHub de l'utilisateur, upsert dans Supabase, et détecte
 * les sessions Claude (cowork web) via les trailers `https://claude.ai/code/session_*`
 * présents dans les messages de commits et descriptions de PRs.
 *
 * Usage : npm run sync:github
 */

import { gh, ghUser, extractSessionIds } from "./lib/github";
import { ownerId, supabase } from "./lib/supabase";

type RepoRow = {
  github_id: number;
  full_name: string;
  owner: string;
  name: string;
  description: string | null;
  language: string | null;
  is_private: boolean;
  is_fork: boolean;
  is_archived: boolean;
  default_branch: string | null;
  stars: number;
  forks: number;
  open_issues: number;
  url: string;
  homepage: string | null;
  topics: string[];
  created_at_gh: string | null;
  updated_at_gh: string | null;
  pushed_at: string | null;
  user_id: string;
};

async function listAllRepos() {
  const out: any[] = [];
  let page = 1;
  while (true) {
    const { data } = await gh().repos.listForAuthenticatedUser({
      per_page: 100,
      page,
      sort: "pushed",
      affiliation: "owner,collaborator",
    });
    out.push(...data);
    if (data.length < 100) break;
    page++;
  }
  return out;
}

async function upsertRepos(repos: any[]) {
  const rows: RepoRow[] = repos.map((r) => ({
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
    user_id: ownerId(),
  }));
  const { error } = await supabase()
    .from("repos")
    .upsert(rows, { onConflict: "full_name" });
  if (error) throw error;
  console.log(`  ✓ upsert ${rows.length} repos`);
}

type SessionAgg = {
  id: string;
  repo_full_name: string;
  branch: string | null;
  first_at: string;
  last_at: string;
  initial_msg: string;
  commits: Array<{
    sha: string;
    message: string;
    author_name: string;
    author_email: string;
    committed_at: string;
    url: string;
    additions?: number;
    deletions?: number;
    files_changed?: number;
  }>;
};

async function scanRepoForSessions(
  owner: string,
  repo: string,
  defaultBranch: string,
  pushedAt: string | null
): Promise<Map<string, SessionAgg>> {
  const sessions = new Map<string, SessionAgg>();

  // 1) liste toutes les branches (limit 200 pour la sécurité)
  const branches: string[] = [];
  try {
    let page = 1;
    while (page <= 2) {
      const { data } = await gh().repos.listBranches({
        owner,
        repo,
        per_page: 100,
        page,
      });
      branches.push(...data.map((b) => b.name));
      if (data.length < 100) break;
      page++;
    }
  } catch {
    branches.push(defaultBranch);
  }

  // 2) pour chaque branche, parcourt les commits et extrait session_*
  const seenShas = new Set<string>();
  for (const branch of branches) {
    try {
      let page = 1;
      while (page <= 5) {
        const { data } = await gh().repos.listCommits({
          owner,
          repo,
          sha: branch,
          per_page: 100,
          page,
        });
        if (data.length === 0) break;
        for (const c of data) {
          if (seenShas.has(c.sha)) continue;
          seenShas.add(c.sha);
          const msg = c.commit.message ?? "";
          const ids = extractSessionIds(msg);
          if (ids.length === 0) continue;
          const ts =
            c.commit.author?.date ?? c.commit.committer?.date ?? new Date().toISOString();
          for (const sid of ids) {
            const existing = sessions.get(sid);
            const commitInfo = {
              sha: c.sha,
              message: msg,
              author_name: c.commit.author?.name ?? "",
              author_email: c.commit.author?.email ?? "",
              committed_at: ts,
              url: c.html_url,
            };
            if (!existing) {
              sessions.set(sid, {
                id: sid,
                repo_full_name: `${owner}/${repo}`,
                branch,
                first_at: ts,
                last_at: ts,
                initial_msg: msg,
                commits: [commitInfo],
              });
            } else {
              existing.commits.push(commitInfo);
              if (ts < existing.first_at) {
                existing.first_at = ts;
                existing.initial_msg = msg;
              }
              if (ts > existing.last_at) existing.last_at = ts;
            }
          }
        }
        if (data.length < 100) break;
        page++;
      }
    } catch (e: any) {
      // 409 = empty repo, skip
      if (e?.status !== 409) console.warn(`    ! branch ${branch}: ${e?.message}`);
    }
  }

  return sessions;
}

async function scanRepoForPRSessions(owner: string, repo: string) {
  const prSessions: Array<{
    session_id: string;
    pr: {
      pr_number: number;
      title: string;
      body: string | null;
      state: string;
      merged: boolean;
      merged_at: string | null;
      created_at: string;
      updated_at: string;
      url: string;
      branch: string | null;
    };
  }> = [];

  try {
    let page = 1;
    while (page <= 3) {
      const { data } = await gh().pulls.list({
        owner,
        repo,
        state: "all",
        per_page: 100,
        page,
      });
      if (data.length === 0) break;
      for (const pr of data) {
        const ids = extractSessionIds(`${pr.title}\n${pr.body ?? ""}`);
        for (const sid of ids) {
          prSessions.push({
            session_id: sid,
            pr: {
              pr_number: pr.number,
              title: pr.title,
              body: pr.body,
              state: pr.state,
              merged: !!pr.merged_at,
              merged_at: pr.merged_at,
              created_at: pr.created_at,
              updated_at: pr.updated_at,
              url: pr.html_url,
              branch: pr.head?.ref ?? null,
            },
          });
        }
      }
      if (data.length < 100) break;
      page++;
    }
  } catch {
    // ignore
  }
  return prSessions;
}

async function persistSessions(
  repoFullName: string,
  repoIdByName: Map<string, number>,
  sessions: Map<string, SessionAgg>,
  prSessions: Awaited<ReturnType<typeof scanRepoForPRSessions>>
) {
  const owner = ownerId();
  const repoId = repoIdByName.get(repoFullName) ?? null;

  // upsert sessions
  const sessionRows = [...sessions.values()].map((s) => ({
    id: s.id,
    source: "github",
    session_url: `https://claude.ai/code/${s.id}`,
    repo_id: repoId,
    repo_full_name: s.repo_full_name,
    branch: s.branch,
    started_at: s.first_at,
    ended_at: s.last_at,
    duration_seconds: Math.max(
      0,
      Math.floor(
        (new Date(s.last_at).getTime() - new Date(s.first_at).getTime()) / 1000
      )
    ),
    initial_user_prompt: s.initial_msg.slice(0, 4000),
    status: "completed",
    user_id: owner,
  }));

  // sessions provenant uniquement de PRs (pas de commit trouvé)
  for (const { session_id, pr } of prSessions) {
    if (sessions.has(session_id)) continue;
    sessionRows.push({
      id: session_id,
      source: "github",
      session_url: `https://claude.ai/code/${session_id}`,
      repo_id: repoId,
      repo_full_name: repoFullName,
      branch: pr.branch,
      started_at: pr.created_at,
      ended_at: pr.updated_at,
      duration_seconds: 0,
      initial_user_prompt: (pr.title + "\n" + (pr.body ?? "")).slice(0, 4000),
      status: pr.merged ? "merged" : pr.state === "open" ? "active" : "completed",
      user_id: owner,
    });
  }

  if (sessionRows.length > 0) {
    const { error } = await supabase()
      .from("claude_sessions")
      .upsert(sessionRows, { onConflict: "id" });
    if (error) throw error;
  }

  // upsert commits
  const commitRows = [...sessions.values()].flatMap((s) =>
    s.commits.map((c) => ({
      session_id: s.id,
      sha: c.sha,
      repo_full_name: s.repo_full_name,
      message: c.message,
      author_name: c.author_name,
      author_email: c.author_email,
      committed_at: c.committed_at,
      url: c.url,
      user_id: owner,
    }))
  );
  if (commitRows.length > 0) {
    const { error } = await supabase()
      .from("claude_session_commits")
      .upsert(commitRows, { onConflict: "session_id,sha" });
    if (error) throw error;
  }

  // upsert PRs
  if (prSessions.length > 0) {
    const prRows = prSessions.map(({ session_id, pr }) => ({
      session_id,
      repo_full_name: repoFullName,
      pr_number: pr.pr_number,
      title: pr.title,
      body: pr.body,
      state: pr.state,
      merged: pr.merged,
      merged_at: pr.merged_at,
      created_at_gh: pr.created_at,
      updated_at_gh: pr.updated_at,
      url: pr.url,
      user_id: owner,
    }));
    const { error } = await supabase()
      .from("claude_session_prs")
      .upsert(prRows, { onConflict: "repo_full_name,pr_number" });
    if (error) throw error;
  }

  return { sessionsCount: sessionRows.length, commitsCount: commitRows.length };
}

async function main() {
  const user = ghUser();
  console.log(`▶ sync GitHub for ${user}`);

  const repos = await listAllRepos();
  console.log(`  found ${repos.length} repos`);

  await upsertRepos(repos);

  // map full_name → repo id (Supabase)
  const { data: dbRepos, error } = await supabase()
    .from("repos")
    .select("id, full_name")
    .eq("user_id", ownerId());
  if (error) throw error;
  const repoIdByName = new Map<string, number>(
    (dbRepos ?? []).map((r: any) => [r.full_name, r.id])
  );

  let totalSessions = 0;
  let totalCommits = 0;

  for (const r of repos) {
    if (r.fork || r.archived) continue;
    const owner = r.owner.login;
    const repo = r.name;
    process.stdout.write(`  ↻ scan ${owner}/${repo} ... `);
    try {
      const sessions = await scanRepoForSessions(
        owner,
        repo,
        r.default_branch,
        r.pushed_at
      );
      const prSessions = await scanRepoForPRSessions(owner, repo);
      if (sessions.size === 0 && prSessions.length === 0) {
        console.log("0 session");
        continue;
      }
      const { sessionsCount, commitsCount } = await persistSessions(
        r.full_name,
        repoIdByName,
        sessions,
        prSessions
      );
      totalSessions += sessionsCount;
      totalCommits += commitsCount;
      console.log(`${sessionsCount} sessions / ${commitsCount} commits`);
    } catch (e: any) {
      console.log(`ERR ${e?.message}`);
    }
  }

  console.log(
    `✔ done. ${totalSessions} sessions et ${totalCommits} commits ingérés.`
  );
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
