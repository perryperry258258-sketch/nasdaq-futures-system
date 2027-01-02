import {
  PAPER_H1A_BRANCH,
  PAPER_H1A_JOURNAL_PATH,
  PAPER_H1A_STATE_PATH,
  PaperH1aJournalRecord,
  PaperH1aState,
  emptyPaperH1aState,
} from "./paperH1aTypes";

const GITHUB_OWNER = "perryperry258258-sketch";
const GITHUB_REPO = "nasdaq-futures-system";

interface GithubFile {
  content: string;
  sha: string;
}

export interface PaperH1aStoreSnapshot {
  state: PaperH1aState;
  journal: PaperH1aJournalRecord[];
  stateSha: string;
  journalSha: string;
}

function token(): string | null {
  return process.env.GITHUB_TOKEN || process.env.GH_TOKEN || null;
}

function headers(auth: boolean): HeadersInit {
  const h: Record<string, string> = { Accept: "application/vnd.github+json" };
  const value = token();
  if (auth && value) h.Authorization = `Bearer ${value}`;
  else if (value) h.Authorization = `Bearer ${value}`;
  return h;
}

async function github(path: string, init?: RequestInit, auth = true): Promise<Response> {
  return fetch(`https://api.github.com/repos/${GITHUB_OWNER}/${GITHUB_REPO}${path}`, {
    ...init,
    headers: { ...headers(auth), ...(init?.headers || {}) },
    cache: "no-store",
  });
}

async function ensureBranch(): Promise<void> {
  const writeToken = token();
  if (!writeToken) throw new Error("GITHUB_TOKEN 環境變數未設定");
  const existing = await github(`/git/ref/heads/${PAPER_H1A_BRANCH}`);
  if (existing.ok) return;
  if (existing.status !== 404) {
    throw new Error(`讀取資料分支失敗 HTTP ${existing.status}`);
  }
  const main = await github("/git/ref/heads/main");
  if (!main.ok) throw new Error(`讀取 main 失敗 HTTP ${main.status}`);
  const mainJson = (await main.json()) as { object: { sha: string } };
  const created = await github("/git/refs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ref: `refs/heads/${PAPER_H1A_BRANCH}`, sha: mainJson.object.sha }),
  });
  if (!created.ok && created.status !== 422) {
    throw new Error(`建立資料分支失敗 HTTP ${created.status}：${await created.text()}`);
  }
}

async function readFile(path: string): Promise<GithubFile | null> {
  const res = await github(`/contents/${path}?ref=${PAPER_H1A_BRANCH}`, undefined, Boolean(token()));
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`讀取 ${path} 失敗 HTTP ${res.status}`);
  return (await res.json()) as GithubFile;
}

async function createBlob(content: string): Promise<string> {
  const res = await github("/git/blobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      content: Buffer.from(content, "utf-8").toString("base64"),
      encoding: "base64",
    }),
  });
  if (!res.ok) throw new Error(`建立 blob 失敗 HTTP ${res.status}：${await res.text()}`);
  const data = (await res.json()) as { sha: string };
  return data.sha;
}

function decode(file: GithubFile | null): string {
  if (!file) return "";
  return Buffer.from(file.content, "base64").toString("utf-8");
}

export async function loadPaperH1aStore(): Promise<PaperH1aStoreSnapshot> {
  const branch = await github(`/git/ref/heads/${PAPER_H1A_BRANCH}`, undefined, Boolean(token()));
  if (branch.status === 404) {
    return { state: emptyPaperH1aState(), journal: [], stateSha: "", journalSha: "" };
  }
  if (!branch.ok) throw new Error(`讀取資料分支失敗 HTTP ${branch.status}`);

  const [stateFile, journalFile] = await Promise.all([
    readFile(PAPER_H1A_STATE_PATH),
    readFile(PAPER_H1A_JOURNAL_PATH),
  ]);
  const stateText = decode(stateFile).trim();
  const journalText = decode(journalFile).trim();
  return {
    state: stateText ? (JSON.parse(stateText) as PaperH1aState) : emptyPaperH1aState(),
    journal: journalText ? (JSON.parse(journalText) as PaperH1aJournalRecord[]) : [],
    stateSha: stateFile?.sha ?? "",
    journalSha: journalFile?.sha ?? "",
  };
}

export async function savePaperH1aStore(
  snapshot: PaperH1aStoreSnapshot,
  state: PaperH1aState,
  journal: PaperH1aJournalRecord[]
): Promise<void> {
  await ensureBranch();
  const stamp = new Date().toISOString();
  const refRes = await github(`/git/ref/heads/${PAPER_H1A_BRANCH}`);
  if (!refRes.ok) throw new Error(`讀取資料分支失敗 HTTP ${refRes.status}`);
  const refJson = (await refRes.json()) as { object: { sha: string } };
  const commitSha = refJson.object.sha;

  const commitRes = await github(`/git/commits/${commitSha}`);
  if (!commitRes.ok) throw new Error(`讀取 commit 失敗 HTTP ${commitRes.status}`);
  const commitJson = (await commitRes.json()) as { tree: { sha: string } };

  const [journalBlob, stateBlob] = await Promise.all([
    createBlob(JSON.stringify(journal, null, 2)),
    createBlob(JSON.stringify(state, null, 2)),
  ]);

  const treeRes = await github("/git/trees", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      base_tree: commitJson.tree.sha,
      tree: [
        { path: PAPER_H1A_JOURNAL_PATH, mode: "100644", type: "blob", sha: journalBlob },
        { path: PAPER_H1A_STATE_PATH, mode: "100644", type: "blob", sha: stateBlob },
      ],
    }),
  });
  if (!treeRes.ok) throw new Error(`建立 tree 失敗 HTTP ${treeRes.status}：${await treeRes.text()}`);
  const treeJson = (await treeRes.json()) as { sha: string };

  const newCommitRes = await github("/git/commits", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      message: `H1a paper journal ${stamp}`,
      tree: treeJson.sha,
      parents: [commitSha],
    }),
  });
  if (!newCommitRes.ok) throw new Error(`建立 commit 失敗 HTTP ${newCommitRes.status}：${await newCommitRes.text()}`);
  const newCommit = (await newCommitRes.json()) as { sha: string };

  const updateRes = await github(`/git/refs/heads/${PAPER_H1A_BRANCH}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sha: newCommit.sha, force: false }),
  });
  if (!updateRes.ok) {
    throw new Error(`更新資料分支失敗 HTTP ${updateRes.status}：${await updateRes.text()}`);
  }
  void snapshot;
}
