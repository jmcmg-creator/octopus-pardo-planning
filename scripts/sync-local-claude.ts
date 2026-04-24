/**
 * Scan ~/.claude/projects/<encoded-cwd>/<session-uuid>.jsonl, parse chaque
 * transcript et upsert dans Supabase. Idempotent : peut tourner sur autant de
 * machines que tu veux, chaque session conserve son hostname.
 *
 * Usage : npm run sync:local
 */

import path from "node:path";
import os from "node:os";
import { aggregateSessionFile, defaultProjectsDir, listSessionFiles } from "./lib/claude-fs";
import { ownerId, supabase } from "./lib/supabase";

async function main() {
  const dir = defaultProjectsDir();
  console.log(`▶ sync local Claude sessions from ${dir}`);
  const files = listSessionFiles(dir);
  console.log(`  found ${files.length} session files on host=${os.hostname()}`);

  if (files.length === 0) return;

  const includeMessages = process.env.SYNC_INCLUDE_MESSAGES !== "0";
  const owner = ownerId();
  const sb = supabase();

  // recense la machine
  await sb.from("machines").upsert(
    {
      hostname: os.hostname(),
      os: `${os.type()} ${os.release()}`,
      username: os.userInfo().username,
      last_seen: new Date().toISOString(),
      sessions_count: files.length,
      user_id: owner,
    },
    { onConflict: "user_id,hostname" }
  );

  let ok = 0;
  let fail = 0;
  let totalMessages = 0;

  for (const f of files) {
    const rel = path.relative(dir, f);
    process.stdout.write(`  ↻ ${rel} ... `);
    try {
      const agg = await aggregateSessionFile(f);
      if (!agg) {
        console.log("skip (empty)");
        continue;
      }

      // Tente de mapper cwd → repo via le slug local dans .git/config (best effort)
      const repoFullName = await guessRepoFullName(agg.cwd);
      let repoId: number | null = null;
      if (repoFullName) {
        const { data } = await sb
          .from("repos")
          .select("id")
          .eq("full_name", repoFullName)
          .maybeSingle();
        repoId = data?.id ?? null;
      }

      const { error } = await sb.from("claude_sessions").upsert(
        {
          id: agg.sessionId,
          source: "local",
          repo_id: repoId,
          repo_full_name: repoFullName,
          cwd: agg.cwd,
          hostname: agg.hostname,
          os: agg.os,
          username: agg.username,
          started_at: agg.startedAt,
          ended_at: agg.endedAt,
          duration_seconds: agg.durationSeconds,
          message_count: agg.messageCount,
          user_message_count: agg.userMessageCount,
          assistant_message_count: agg.assistantMessageCount,
          tool_use_count: agg.toolUseCount,
          tokens_input: agg.tokensInput,
          tokens_output: agg.tokensOutput,
          tokens_cache_read: agg.tokensCacheRead,
          tokens_cache_write: agg.tokensCacheWrite,
          initial_user_prompt: agg.initialUserPrompt,
          last_user_prompt: agg.lastUserPrompt,
          models: agg.models,
          status: "completed",
          user_id: owner,
        },
        { onConflict: "id" }
      );
      if (error) throw error;

      if (includeMessages && agg.messages.length > 0) {
        // remplace l'ancien transcript pour rester cohérent en cas de reprise
        await sb.from("claude_session_messages").delete().eq("session_id", agg.sessionId);
        // chunk 500 pour rester sous la limite payload
        for (let i = 0; i < agg.messages.length; i += 500) {
          const chunk = agg.messages.slice(i, i + 500).map((m) => ({
            session_id: agg.sessionId,
            seq: m.seq,
            role: m.role,
            content: m.content,
            tool_name: m.tool_name,
            tokens_in: m.tokens_in,
            tokens_out: m.tokens_out,
            ts: m.ts,
            user_id: owner,
          }));
          const { error: mErr } = await sb.from("claude_session_messages").insert(chunk);
          if (mErr) throw mErr;
          totalMessages += chunk.length;
        }
      }

      ok++;
      console.log(`OK (${agg.messageCount} msg)`);
    } catch (e: any) {
      fail++;
      console.log(`ERR ${e?.message}`);
    }
  }

  console.log(`✔ done. ${ok} sessions, ${totalMessages} messages, ${fail} errors`);
}

/** Best-effort : lit .git/config et déduit owner/repo depuis l'URL remote. */
async function guessRepoFullName(cwd: string | null): Promise<string | null> {
  if (!cwd) return null;
  try {
    const fs = await import("node:fs/promises");
    const cfg = await fs.readFile(path.join(cwd, ".git", "config"), "utf8");
    const m = cfg.match(/url\s*=\s*(.+)/);
    if (!m) return null;
    const url = m[1].trim();
    // git@github.com:owner/repo.git ou https://github.com/owner/repo(.git)
    const ssh = url.match(/github\.com[:/]+([^/\s]+)\/([^/\s.]+?)(?:\.git)?$/);
    if (ssh) return `${ssh[1]}/${ssh[2]}`;
  } catch {
    // ignore
  }
  return null;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
