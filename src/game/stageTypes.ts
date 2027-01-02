import type { RepoMainTab } from '../components/RepositoryWorkspace.tsx';
import type { QuickCommandChip } from '../components/TerminalPanel.tsx';
import {
  hasConflictMarkers,
  type CommandExecutionResult,
  type GitRepoState,
  type PullRequestReviewState,
  type TerminalLine,
} from '../git/index.ts';
import type { PlayerRole } from './roles.ts';

/** ワールド（チャプター）定義 */
export interface WorldDefinition {
  id: number;
  title: string;
  subtitle: string;
  role: PlayerRole;
  stageIds: string[];
}

/** ステージごとのランタイム補助フラグ（Botイベントの発火済み管理など） */
export interface StageRuntimeFlags {
  /** Stage 3-2 / 3-3: 管理者Botが差し戻した時点のPR先端コミットハッシュ */
  rejectedAtHash?: string;
  /** Stage 4-2 / 4-3 / 4-4: 開発者Botが修正コミットをPush済みかどうか */
  botFixedPr?: boolean;
  /** Stage 5-2 / 5-3 / 5-4 / 7-4: 別メンバーBotが origin/main を先行更新済みかどうか */
  teammateBotPushed?: boolean;
  /** Stage 6-4 / 7-3 / 9-1: reflog・blame・grep・show 等で調査実行したかどうか */
  inspectedHistory?: boolean;
  /** Stage 8-3: git merge --squash を実行したかどうか */
  usedSquashMerge?: boolean;
  /** Stage 10-2: Issueトリアージの進行フラグ */
  issueTriaged?: boolean;
}

/** チェックリスト1項目 */
export interface StageCheckItem {
  id: string;
  label: string;
  done: boolean;
}

/** ステージ判定結果 */
export interface StageEvaluation {
  items: StageCheckItem[];
  isCleared: boolean;
}

/** Botイベントによって画面に表示するトースト通知 */
export interface BotNotification {
  title: string;
  body: string;
  tone: 'info' | 'warning' | 'success' | 'danger';
}

/** Botハンドラの実行結果 */
export interface BotEventResult {
  state: GitRepoState;
  runtime: StageRuntimeFlags;
  notifications: BotNotification[];
  terminalLines?: TerminalLine[];
  focusPrNumber?: number;
  focusIssueNumber?: number;
  switchTab?: RepoMainTab;
}

/** ステージ定義インターフェース */
export interface StageDefinition {
  id: string;
  /** 表示用コード（例: 1-1, 3-2, 11-4） */
  code: string;
  worldId: number;
  stepInWorld: number;
  /** 通し番号（1〜44） */
  number: number;
  /** 難易度（1: 基礎 / 2: 実践 / 3: 応用・ボス） */
  difficulty: 1 | 2 | 3;
  isBoss?: boolean;
  title: string;
  subtitle: string;
  role: PlayerRole;
  xpReward: number;
  repoName: string;
  defaultTab: RepoMainTab;
  commandsLearned: string[];
  story: string;
  clearSummary: string;
  hints: string[];
  createInitialState: () => GitRepoState;
  getQuickChips: (state: GitRepoState, runtime: StageRuntimeFlags) => QuickCommandChip[];
  evaluate: (state: GitRepoState, runtime: StageRuntimeFlags) => StageEvaluation;
  /** マージ前ガード（秘密鍵流出・XSS・SQLi・Squash方式チェック・重要ファイル誤削除の防止） */
  beforeMergeGuard?: (
    state: GitRepoState,
    prNumber: number,
    strategy?: 'merge' | 'squash',
  ) => { allowed: boolean; reason?: string };
  /** Botイベント：PR作成時 */
  onPrCreated?: (
    state: GitRepoState,
    runtime: StageRuntimeFlags,
    prNumber: number,
  ) => BotEventResult | null;
  /** Botイベント：ターミナルコマンド実行後 */
  onCommandExecuted?: (
    state: GitRepoState,
    runtime: StageRuntimeFlags,
    result: CommandExecutionResult,
  ) => BotEventResult | null;
  /** Botイベント：PRレビュー送信時 */
  onPrReviewed?: (
    state: GitRepoState,
    runtime: StageRuntimeFlags,
    prNumber: number,
    reviewState: PullRequestReviewState,
  ) => BotEventResult | null;
  /** Botイベント：Issue作成時 */
  onIssueCreated?: (
    state: GitRepoState,
    runtime: StageRuntimeFlags,
    issueNumber: number,
  ) => BotEventResult | null;
  /** Botイベント：Issue更新時（ラベル・アサイン・コメント・クローズ） */
  onIssueUpdated?: (
    state: GitRepoState,
    runtime: StageRuntimeFlags,
    issueNumber: number,
  ) => BotEventResult | null;
}

/** 初期コミット（親が空のルートコミット）のハッシュを取得する */
export function findRootCommitHash(state: GitRepoState): string | null {
  const root = Object.values(state.commits).find((c) => c.parents.length === 0);
  return root?.hash ?? null;
}

/** ツリー内の全ファイルにコンフリクトマーカーが残っていないか検証する */
export function treeHasNoConflictMarkers(tree: Record<string, string>): boolean {
  return Object.values(tree).every((content) => !hasConflictMarkers(content));
}

/** 指定コミットから到達可能な全コミット数を数える */
export function countCommitsFromRoot(state: GitRepoState, tipHash: string | undefined): number {
  if (!tipHash || !state.commits[tipHash]) return 0;
  let count = 0;
  const visited = new Set<string>();
  const stack = [tipHash];
  while (stack.length > 0) {
    const h = stack.pop()!;
    if (visited.has(h) || !state.commits[h]) continue;
    visited.add(h);
    count++;
    for (const p of state.commits[h].parents) {
      stack.push(p);
    }
  }
  return count;
}
