import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import readline from "node:readline";

export type ClaudeMessage = {
  type?: string;          // 'user' | 'assistant' | 'system' | 'tool_use' | ...
  uuid?: string;
  parentUuid?: string | null;
  sessionId?: string;
  cwd?: string;
  timestamp?: string;
  message?: any;          // contenu Anthropic (role/content)
  toolUseResult?: any;
  isMeta?: boolean;
};

export type SessionAggregate = {
  sessionId: string;
  filePath: string;
  cwd: string | null;
  hostname: string;
  os: string;
  username: string;
  startedAt: string | null;
  endedAt: string | null;
  durationSeconds: number;
  messageCount: number;
  userMessageCount: number;
  assistantMessageCount: number;
  toolUseCount: number;
  tokensInput: number;
  tokensOutput: number;
  tokensCacheRead: number;
  tokensCacheWrite: number;
  initialUserPrompt: string | null;
  lastUserPrompt: string | null;
  models: string[];
  messages: Array<{
    seq: number;
    role: string;
    content: string;
    tool_name: string | null;
    tokens_in: number;
    tokens_out: number;
    ts: string | null;
  }>;
};

/** Default ~/.claude/projects */
export function defaultProjectsDir(): string {
  return process.env.CLAUDE_PROJECTS_DIR || path.join(os.homedir(), ".claude", "projects");
}

/** Walks the projects dir and returns every session JSONL file. */
export function listSessionFiles(rootDir: string): string[] {
  if (!fs.existsSync(rootDir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(rootDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const sub = path.join(rootDir, entry.name);
    for (const f of fs.readdirSync(sub)) {
      if (f.endsWith(".jsonl")) out.push(path.join(sub, f));
    }
  }
  return out;
}

function extractText(msg: any): string {
  if (!msg) return "";
  if (typeof msg === "string") return msg;
  const content = msg.content;
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content
      .map((c: any) => {
        if (typeof c === "string") return c;
        if (c?.type === "text") return c.text ?? "";
        if (c?.type === "tool_use") return `[tool_use:${c.name}]`;
        if (c?.type === "tool_result")
          return typeof c.content === "string" ? c.content : "[tool_result]";
        return "";
      })
      .join("\n");
  }
  return "";
}

function extractToolName(msg: any): string | null {
  if (!msg?.content || !Array.isArray(msg.content)) return null;
  const tu = msg.content.find((c: any) => c?.type === "tool_use");
  return tu?.name ?? null;
}

/** Streams a JSONL transcript and aggregates session metadata. */
export async function aggregateSessionFile(
  filePath: string
): Promise<SessionAggregate | null> {
  const stream = fs.createReadStream(filePath, { encoding: "utf8" });
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });

  let sessionId: string | null = null;
  let cwd: string | null = null;
  let startedAt: string | null = null;
  let endedAt: string | null = null;
  let messageCount = 0;
  let userCount = 0;
  let assistantCount = 0;
  let toolUseCount = 0;
  let tokensIn = 0;
  let tokensOut = 0;
  let tokensCacheRead = 0;
  let tokensCacheWrite = 0;
  let initialPrompt: string | null = null;
  let lastUserPrompt: string | null = null;
  const models = new Set<string>();
  const messages: SessionAggregate["messages"] = [];
  let seq = 0;

  for await (const line of rl) {
    if (!line.trim()) continue;
    let m: ClaudeMessage;
    try {
      m = JSON.parse(line);
    } catch {
      continue;
    }
    if (!sessionId && m.sessionId) sessionId = m.sessionId;
    if (!cwd && m.cwd) cwd = m.cwd;
    const ts = m.timestamp ?? null;
    if (ts) {
      if (!startedAt || ts < startedAt) startedAt = ts;
      if (!endedAt || ts > endedAt) endedAt = ts;
    }

    const role = m.message?.role ?? m.type ?? "system";
    const text = extractText(m.message);
    const toolName = extractToolName(m.message);

    messageCount++;
    if (role === "user") {
      userCount++;
      if (text && !initialPrompt && !m.isMeta) initialPrompt = text;
      if (text && !m.isMeta) lastUserPrompt = text;
    } else if (role === "assistant") {
      assistantCount++;
      if (m.message?.model) models.add(m.message.model);
      const u = m.message?.usage;
      if (u) {
        tokensIn += u.input_tokens ?? 0;
        tokensOut += u.output_tokens ?? 0;
        tokensCacheRead += u.cache_read_input_tokens ?? 0;
        tokensCacheWrite += u.cache_creation_input_tokens ?? 0;
      }
    }
    if (toolName) toolUseCount++;

    messages.push({
      seq: seq++,
      role,
      content: text.slice(0, 32_000),
      tool_name: toolName,
      tokens_in: m.message?.usage?.input_tokens ?? 0,
      tokens_out: m.message?.usage?.output_tokens ?? 0,
      ts,
    });
  }

  if (!sessionId) {
    // fallback : utiliser le nom de fichier (sans extension)
    sessionId = path.basename(filePath, ".jsonl");
  }

  const durationSeconds =
    startedAt && endedAt
      ? Math.max(0, Math.floor((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000))
      : 0;

  return {
    sessionId,
    filePath,
    cwd,
    hostname: os.hostname(),
    os: `${os.type()} ${os.release()}`,
    username: os.userInfo().username,
    startedAt,
    endedAt,
    durationSeconds,
    messageCount,
    userMessageCount: userCount,
    assistantMessageCount: assistantCount,
    toolUseCount,
    tokensInput: tokensIn,
    tokensOutput: tokensOut,
    tokensCacheRead,
    tokensCacheWrite,
    initialUserPrompt: initialPrompt?.slice(0, 4000) ?? null,
    lastUserPrompt: lastUserPrompt?.slice(0, 4000) ?? null,
    models: [...models],
    messages,
  };
}
