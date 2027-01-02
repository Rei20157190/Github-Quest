import { cloneRepoState, nextTimestamp } from './engine.ts';
import type {
  GitRepoState,
  Issue,
  IssueLabel,
} from './types.ts';

/**
 * PRタイトル・本文から自動クローズ対象の Issue 番号を抽出する。
 * 対応キーワード: Closes #N / Fixes #N / Resolves #N（大文字小文字不問・複数対応）
 */
export function extractClosingIssueNumbers(text: string): number[] {
  const matches = new Set<number>();
  const pattern = /(?:closes|closed|close|fixes|fixed|fix|resolves|resolved|resolve)\s+#(\d+)/gi;
  let match: RegExpExecArray | null = pattern.exec(text);
  while (match !== null) {
    const num = Number.parseInt(match[1], 10);
    if (Number.isFinite(num) && num > 0) {
      matches.add(num);
    }
    match = pattern.exec(text);
  }
  return Array.from(matches).sort((a, b) => a - b);
}

/** Issue ラベルの日本語表示メタデータ */
export const ISSUE_LABEL_META: Record<
  IssueLabel,
  { label: string; description: string; badgeClass: string }
> = {
  bug: {
    label: 'bug',
    description: '不具合・バグ報告',
    badgeClass: 'border-[#f85149]/50 bg-[#da3633]/15 text-[#ff7b72]',
  },
  incident: {
    label: 'incident',
    description: '本番障害・緊急インシデント',
    badgeClass: 'border-[#f0883e]/60 bg-[#f0883e]/15 text-[#f0883e]',
  },
  security: {
    label: 'security',
    description: 'セキュリティ脆弱性・機密問題',
    badgeClass: 'border-[#e3b341]/60 bg-[#d29922]/15 text-[#f2cc60]',
  },
  enhancement: {
    label: 'enhancement',
    description: '機能改善・新機能提案',
    badgeClass: 'border-[#388bfd]/50 bg-[#1f6feb]/15 text-[#79c0ff]',
  },
  duplicate: {
    label: 'duplicate',
    description: '既存Issueとの重複報告',
    badgeClass: 'border-[#8b949e]/50 bg-[#30363d]/40 text-[#c9d1d9]',
  },
  'needs-repro': {
    label: 'needs-repro',
    description: '再現手順・環境情報の確認待ち',
    badgeClass: 'border-[#39c5cf]/50 bg-[#39c5cf]/15 text-[#56d4dd]',
  },
  documentation: {
    label: 'documentation',
    description: 'ドキュメント・手順書の更新',
    badgeClass: 'border-[#3fb950]/50 bg-[#238636]/15 text-[#56d364]',
  },
};

/** 新規 Issue を作成する */
export function createIssue(
  state: GitRepoState,
  params: {
    title: string;
    body: string;
    author: string;
    authorRole?: string;
    labels?: IssueLabel[];
    assignees?: string[];
  },
): { ok: true; state: GitRepoState; issue: Issue } | { ok: false; error: string } {
  const title = params.title.trim();
  if (!title) {
    return { ok: false, error: 'Issue のタイトルを入力してください。' };
  }
  const next = cloneRepoState(state);
  const number = next.remote.nextIssueNumber;
  const timestamp = nextTimestamp(next);

  const issue: Issue = {
    number,
    title,
    body: params.body.trim() || '（詳細説明は記入されていません）',
    author: params.author,
    status: 'open',
    labels: params.labels ? Array.from(new Set(params.labels)) : [],
    assignees: params.assignees ? Array.from(new Set(params.assignees)) : [],
    createdAt: timestamp,
    events: [],
  };

  next.remote.issues.push(issue);
  next.remote.nextIssueNumber = number + 1;
  return { ok: true, state: next, issue };
}

/** Issue にコメントを投稿する */
export function commentOnIssue(
  state: GitRepoState,
  issueNumber: number,
  params: { author: string; authorRole?: string; body: string },
): { ok: true; state: GitRepoState; issue: Issue } | { ok: false; error: string } {
  const body = params.body.trim();
  if (!body) {
    return { ok: false, error: 'コメント内容を入力してください。' };
  }
  const next = cloneRepoState(state);
  const issue = next.remote.issues.find((i) => i.number === issueNumber);
  if (!issue) {
    return { ok: false, error: `Issue #${issueNumber} が見つかりません。` };
  }
  const timestamp = nextTimestamp(next);
  issue.events.push({
    id: `issue-evt-${next.historyCounter}-${issue.events.length + 1}`,
    type: 'comment',
    author: params.author,
    authorRole: params.authorRole,
    body,
    timestamp,
  });
  return { ok: true, state: next, issue };
}

/** Issue のラベルを付与/解除トグルする */
export function toggleIssueLabel(
  state: GitRepoState,
  issueNumber: number,
  label: IssueLabel,
  actor = 'you',
): { ok: true; state: GitRepoState; issue: Issue } | { ok: false; error: string } {
  const next = cloneRepoState(state);
  const issue = next.remote.issues.find((i) => i.number === issueNumber);
  if (!issue) {
    return { ok: false, error: `Issue #${issueNumber} が見つかりません。` };
  }
  const exists = issue.labels.includes(label);
  if (exists) {
    issue.labels = issue.labels.filter((l) => l !== label);
  } else {
    issue.labels.push(label);
  }
  const timestamp = nextTimestamp(next);
  issue.events.push({
    id: `issue-evt-${next.historyCounter}-${issue.events.length + 1}`,
    type: exists ? 'unlabeled' : 'labeled',
    author: actor,
    body: exists ? `ラベル「${label}」を外しました` : `ラベル「${label}」を付与しました`,
    timestamp,
  });
  return { ok: true, state: next, issue };
}

/** Issue の担当者（Assignee）を付与/解除トグルする */
export function toggleIssueAssignee(
  state: GitRepoState,
  issueNumber: number,
  assignee = 'you',
  actor = 'you',
): { ok: true; state: GitRepoState; issue: Issue } | { ok: false; error: string } {
  const next = cloneRepoState(state);
  const issue = next.remote.issues.find((i) => i.number === issueNumber);
  if (!issue) {
    return { ok: false, error: `Issue #${issueNumber} が見つかりません。` };
  }
  const exists = issue.assignees.includes(assignee);
  if (exists) {
    issue.assignees = issue.assignees.filter((a) => a !== assignee);
  } else {
    issue.assignees.push(assignee);
  }
  const timestamp = nextTimestamp(next);
  issue.events.push({
    id: `issue-evt-${next.historyCounter}-${issue.events.length + 1}`,
    type: exists ? 'unassigned' : 'assigned',
    author: actor,
    body: exists ? `担当（${assignee}）を解除しました` : `${assignee} を担当者に割り当てました`,
    timestamp,
  });
  return { ok: true, state: next, issue };
}

/** Issue をクローズする */
export function closeIssue(
  state: GitRepoState,
  issueNumber: number,
  actor = 'you',
  actorRole?: string,
  reason?: string,
): { ok: true; state: GitRepoState; issue: Issue } | { ok: false; error: string } {
  const next = cloneRepoState(state);
  const issue = next.remote.issues.find((i) => i.number === issueNumber);
  if (!issue) {
    return { ok: false, error: `Issue #${issueNumber} が見つかりません。` };
  }
  if (issue.status === 'closed') {
    return { ok: false, error: `Issue #${issueNumber} はすでにクローズ済みです。` };
  }
  issue.status = 'closed';
  const timestamp = nextTimestamp(next);
  issue.events.push({
    id: `issue-evt-${next.historyCounter}-${issue.events.length + 1}`,
    type: 'closed',
    author: actor,
    authorRole: actorRole,
    body: reason ?? 'この Issue をクローズしました。',
    timestamp,
  });
  return { ok: true, state: next, issue };
}

/** クローズ済み Issue を再オープンする */
export function reopenIssue(
  state: GitRepoState,
  issueNumber: number,
  actor = 'you',
  actorRole?: string,
): { ok: true; state: GitRepoState; issue: Issue } | { ok: false; error: string } {
  const next = cloneRepoState(state);
  const issue = next.remote.issues.find((i) => i.number === issueNumber);
  if (!issue) {
    return { ok: false, error: `Issue #${issueNumber} が見つかりません。` };
  }
  if (issue.status === 'open') {
    return { ok: false, error: `Issue #${issueNumber} はすでにオープン状態です。` };
  }
  issue.status = 'open';
  issue.closedByPrNumber = undefined;
  const timestamp = nextTimestamp(next);
  issue.events.push({
    id: `issue-evt-${next.historyCounter}-${issue.events.length + 1}`,
    type: 'reopened',
    author: actor,
    authorRole: actorRole,
    body: 'この Issue を再オープンしました。',
    timestamp,
  });
  return { ok: true, state: next, issue };
}
