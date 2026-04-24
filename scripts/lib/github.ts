import { Octokit } from "@octokit/rest";
import "dotenv/config";

let _octokit: Octokit | null = null;

export function gh(): Octokit {
  if (_octokit) return _octokit;
  const token = process.env.GITHUB_TOKEN;
  if (!token) throw new Error("Missing GITHUB_TOKEN in .env");
  _octokit = new Octokit({ auth: token });
  return _octokit;
}

export function ghUser(): string {
  const u = process.env.GITHUB_USERNAME;
  if (!u) throw new Error("Missing GITHUB_USERNAME in .env");
  return u;
}

const SESSION_RE = /https?:\/\/claude\.ai\/code\/(session_[A-Za-z0-9_-]+)/g;

/** Extracts every Claude session id referenced in a string. */
export function extractSessionIds(text: string | null | undefined): string[] {
  if (!text) return [];
  const ids = new Set<string>();
  for (const m of text.matchAll(SESSION_RE)) ids.add(m[1]);
  return [...ids];
}
