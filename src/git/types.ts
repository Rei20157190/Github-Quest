/**
 * インメモリGitエンジンの型定義。
 * 本物のGitのDAG構造（コミット・親ポインタ・ツリー・インデックス・ワーキングツリー・リモート・PR・Bisect）を表現する。
 */

/** コミットオブジェクト（DAGノード） */
export interface GitCommit {
  /** コミットハッシュ（40文字相当の16進文字列） */
  hash: string;
  /** 親コミットハッシュ配列（初期コミットは空、通常コミットは1件、マージコミットは2件） */
  parents: string[];
  /** コミットメッセージ */
  message: string;
  /** 作成者名 */
  author: string;
  /** 作成日時（エポックミリ秒） */
  timestamp: number;
  /** そのコミット時点のファイルスナップショット（パス -> 内容） */
  tree: Record<string, string>;
}

/** HEADの参照先（通常ブランチまたはデタッチドHEAD） */
export type GitHead =
  | { type: 'branch'; branch: string }
  | { type: 'detached'; hash: string };

/** 進行中のマージ状態（コンフリクト解消待ち） */
export interface GitMergeState {
  /** マージ対象の表示ラベル（例: origin/main, feature/login） */
  targetRef: string;
  /** マージ対象コミットハッシュ */
  targetCommitHash: string;
  /** 未解消のコンフリクトファイル一覧 */
  conflictedFiles: string[];
}

/** 進行中の git bisect（二分探索）セッション状態 */
export interface GitBisectState {
  /** bisect 開始前のブランチ名（デタッチド開始時は null） */
  originalBranch: string | null;
  /** bisect 開始前の HEAD コミットハッシュ */
  originalHeadHash: string;
  /** 最も古い既知の bad コミットハッシュ */
  badHash: string | null;
  /** 既知の good コミットハッシュ一覧 */
  goodHashes: string[];
  /** 残りの探索候補コミット（古い順 → 最新 badHash） */
  candidates: string[];
  /** 特定された最初の bad コミットハッシュ */
  foundBadHash?: string;
}

/** Pull Request の状態 */
export type PullRequestStatus = 'open' | 'merged' | 'closed';

/** Pull Request のレビュー状態 */
export type PullRequestReviewState = 'pending' | 'changes_requested' | 'approved';

/** PRタイムライン上のイベント種別 */
export type PRTimelineEventType =
  | 'comment'
  | 'review_changes_requested'
  | 'review_approved'
  | 'commit_pushed'
  | 'merged'
  | 'closed'
  | 'reopened';

/** PRタイムラインイベント */
export interface PRTimelineEvent {
  id: string;
  type: PRTimelineEventType;
  author: string;
  authorRole?: string;
  body: string;
  timestamp: number;
  commitHash?: string;
}

/** Pull Request オブジェクト */
export interface PullRequest {
  number: number;
  title: string;
  description: string;
  baseBranch: string;
  headBranch: string;
  author: string;
  status: PullRequestStatus;
  reviewState: PullRequestReviewState;
  /** 一度でも変更要求（Request changes）を受けたかどうか */
  everRequestedChanges: boolean;
  /** マージ時に生成されたマージコミットのハッシュ */
  mergeCommitHash?: string;
  /** どのマージ方式で統合されたか（通常マージ / Squash） */
  mergeStrategy?: 'merge' | 'squash';
  createdAt: number;
  events: PRTimelineEvent[];
}

/** git stash で退避した変更スナップショット */
export interface GitStashEntry {
  id: string;
  branch: string;
  message: string;
  headHash: string;
  index: Record<string, string>;
  workingDir: Record<string, string>;
  createdAt: number;
}

/** git reflog の1エントリ（HEAD移動履歴） */
export interface GitReflogEntry {
  hash: string;
  action: string;
  message: string;
  timestamp: number;
}

/** Issue の状態 */
export type IssueStatus = 'open' | 'closed';

/** Issue ラベル種別 */
export type IssueLabel =
  | 'bug'
  | 'incident'
  | 'enhancement'
  | 'security'
  | 'duplicate'
  | 'needs-repro'
  | 'documentation';

/** Issue タイムラインイベント種別 */
export type IssueTimelineEventType =
  | 'comment'
  | 'labeled'
  | 'unlabeled'
  | 'assigned'
  | 'unassigned'
  | 'closed'
  | 'reopened'
  | 'closed_by_pr';

/** Issue タイムラインイベント */
export interface IssueTimelineEvent {
  id: string;
  type: IssueTimelineEventType;
  author: string;
  authorRole?: string;
  body: string;
  timestamp: number;
  prNumber?: number;
}

/** GitHub Issues オブジェクト */
export interface Issue {
  number: number;
  title: string;
  body: string;
  author: string;
  status: IssueStatus;
  labels: IssueLabel[];
  assignees: string[];
  createdAt: number;
  /** PR マージ（Closes #N など）により自動クローズされた場合の PR 番号 */
  closedByPrNumber?: number;
  events: IssueTimelineEvent[];
}

/** リモートリポジトリ（origin）の状態 */
export interface GitRemoteState {
  /** リモートブランチ（refs/heads/* -> コミットハッシュ） */
  branches: Record<string, string>;
  /** リモートタグ（refs/tags/* -> コミットハッシュ） */
  tags: Record<string, string>;
  /** リモート側のコミットオブジェクトストア */
  commits: Record<string, GitCommit>;
  /** リモート上のPull Request一覧 */
  pullRequests: PullRequest[];
  /** 次に採番するPR番号 */
  nextPrNumber: number;
  /** リモート上のIssue一覧 */
  issues: Issue[];
  /** 次に採番するIssue番号 */
  nextIssueNumber: number;
}

/** ローカル＋リモートを含めたリポジトリ全体状態（JSONシリアライズ可能） */
export interface GitRepoState {
  owner: string;
  repoName: string;
  defaultBranch: string;
  head: GitHead;
  /** 直前にいたブランチ名（git switch - 用） */
  previousBranch: string | null;
  /** ローカルブランチ（refs/heads/* -> コミットハッシュ） */
  branches: Record<string, string>;
  /** リモート追跡ブランチ（refs/remotes/origin/* -> コミットハッシュ） */
  remoteTracking: Record<string, string>;
  /** ローカルタグ（refs/tags/* -> コミットハッシュ） */
  tags: Record<string, string>;
  /** ローカルのコミットオブジェクトストア */
  commits: Record<string, GitCommit>;
  /** ステージングエリア（インデックス）のスナップショット */
  index: Record<string, string>;
  /** ワーキングツリーのファイル群 */
  workingDir: Record<string, string>;
  /** コンフリクト発生中などのマージ状態 */
  mergeState: GitMergeState | null;
  /** 進行中の git bisect 状態 */
  bisectState: GitBisectState | null;
  /** git stash スタック（先頭 index=0 が最新 stash@{0}） */
  stashes: GitStashEntry[];
  /** git reflog（先頭 index=0 が最新 HEAD@{0}） */
  reflog: GitReflogEntry[];
  /** リモートリポジトリ（origin） */
  remote: GitRemoteState;
  /** 決定論的ハッシュ生成・時刻採番用の連番カウンタ */
  historyCounter: number;
  /** コンフリクトを経験した回数（ステージ判定用） */
  conflictsEncountered: number;
  /** 削除済みブランチ名履歴（Stage 2-4 / 8-1 判定用） */
  deletedBranches: string[];
  /** 改名済みブランチ履歴（Stage 8-1 判定用） */
  renamedBranches: Array<{ from: string; to: string }>;
  /** 削除済みリモートブランチ名履歴（Stage 9-2 判定用） */
  deletedRemoteBranches: string[];
  /** --force / --force-with-lease で更新したブランチ履歴（Stage 8-2 判定用） */
  forcePushedBranches: string[];
  /** git bisect で特定した bad コミットハッシュ一覧（Stage 8-4 / 9-4 判定用） */
  bisectFoundHashes: string[];
  /** git clean -f で掃除したファイル一覧（Stage 8-3 判定用） */
  cleanedFiles: string[];
  /** stash を使った回数（Stage 3-4 判定用） */
  stashUsedCount: number;
}

/** ファイルの変更ステータス種別 */
export type FileChangeKind = 'added' | 'modified' | 'deleted';

/** ステータス一覧に表示する変更項目 */
export interface FileStatusItem {
  path: string;
  kind: FileChangeKind;
}

/** ワーキングツリー全体の状態サマリ */
export interface WorkingTreeStatus {
  branch: string | null;
  headHash: string;
  ahead: number;
  behind: number;
  hasUpstream: boolean;
  staged: FileStatusItem[];
  unstaged: FileStatusItem[];
  untracked: string[];
  ignored: string[];
  conflicted: string[];
  isClean: boolean;
}

/** Diffの1行 */
export interface DiffLine {
  type: 'context' | 'add' | 'del';
  oldLine: number | null;
  newLine: number | null;
  content: string;
}

/** Unified Diff のハンク（@@ -a,b +c,d @@） */
export interface DiffHunk {
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  header: string;
  lines: DiffLine[];
}

/** ファイル単位のDiff結果 */
export interface FileDiff {
  filePath: string;
  status: FileChangeKind;
  additions: number;
  deletions: number;
  hunks: DiffHunk[];
}

/** 疑似ターミナルに出力する1行 */
export interface TerminalLine {
  text: string;
  tone?: 'default' | 'muted' | 'success' | 'error' | 'warning' | 'info' | 'diff-add' | 'diff-del' | 'diff-hunk' | 'command';
}

/** コマンド実行結果 */
export interface CommandExecutionResult {
  state: GitRepoState;
  lines: TerminalLine[];
  exitCode: number;
  clearTerminal?: boolean;
  /** 実行した主要Gitアクション（Botイベント発火のトリガー判定用） */
  action?:
    | 'add'
    | 'commit'
    | 'switch'
    | 'branch'
    | 'merge'
    | 'fetch'
    | 'pull'
    | 'push'
    | 'status'
    | 'diff'
    | 'log'
    | 'restore'
    | 'reset'
    | 'stash'
    | 'tag'
    | 'cherry-pick'
    | 'revert'
    | 'rebase'
    | 'reflog'
    | 'show'
    | 'blame'
    | 'mv'
    | 'rm'
    | 'bisect'
    | 'clean'
    | 'grep'
    | 'other';
  /** 追加メタ情報（Push先ブランチ名・タグ名・Bisect特定ハッシュなど） */
  meta?: {
    branch?: string;
    tag?: string;
    commitHash?: string;
    hadConflict?: boolean;
    amended?: boolean;
    forcePush?: boolean;
    forceWithLease?: boolean;
    deletedRemoteBranch?: string;
    bisectFoundHash?: string;
    squashMerged?: boolean;
    restoredFromRef?: string;
  };
}
