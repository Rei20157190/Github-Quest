import type { RepoMainTab } from '../components/RepositoryWorkspace.tsx';
import type { QuickCommandChip } from '../components/TerminalPanel.tsx';
import {
  addPullRequestReview,
  commitDirectlyToRemote,
  createInitialRepo,
  createPullRequest,
  executeCommand,
  getCurrentBranch,
  getWorkingTreeStatus,
  hasConflictMarkers,
  isAncestor,
  mergePullRequest,
  writeWorkingFile,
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
  /** Stage 3-2: 管理者Botが差し戻した時点のPR先端コミットハッシュ */
  stage32RejectedAtHash?: string;
  /** Stage 4-2: 開発者Botが秘密鍵修正コミットをPush済みかどうか */
  stage42BotFixedSecret?: boolean;
  /** Stage 4-3: 開発者Botが割引計算バグ修正コミットをPush済みかどうか */
  stage43BotFixedCalc?: boolean;
  /** Stage 5-2 / 5-3: 別メンバーBotが origin/main を先行更新済みかどうか */
  teammateBotPushed?: boolean;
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
  switchTab?: RepoMainTab;
}

/** ステージ定義インターフェース */
export interface StageDefinition {
  id: string;
  /** 表示用コード（例: 1-1, 3-2, 5-3） */
  code: string;
  worldId: number;
  stepInWorld: number;
  /** 通し番号（1〜15） */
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
  /** マージ前ガード（秘密鍵流出・ロジックバグ・重要ファイル誤削除の防止） */
  beforeMergeGuard?: (state: GitRepoState, prNumber: number) => { allowed: boolean; reason?: string };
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
}

/* ============================================================================
 * ヘルパー関数
 * ============================================================================ */

function findRootCommitHash(state: GitRepoState): string | null {
  const root = Object.values(state.commits).find((c) => c.parents.length === 0);
  return root?.hash ?? null;
}

function treeHasNoConflictMarkers(tree: Record<string, string>): boolean {
  return Object.values(tree).every((content) => !hasConflictMarkers(content));
}

function countCommitsFromRoot(state: GitRepoState, tipHash: string | undefined): number {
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

/* ============================================================================
 * World 1: Gitの基礎と履歴管理（個人開発ロール）
 * ============================================================================ */

const STAGE_1_1: StageDefinition = {
  id: '1-1',
  code: '1-1',
  worldId: 1,
  stepInWorld: 1,
  number: 1,
  difficulty: 1,
  title: '状態確認と初コミット',
  subtitle: 'ファイルを編集してステージングし、最初のコミットを記録しよう',
  role: 'solo',
  xpReward: 80,
  repoName: 'hello-git',
  defaultTab: 'code',
  commandsLearned: ['git status', 'git add', 'git commit -m'],
  story:
    'まずは個人開発の基本から！Code タブで `README.md`（または `greeting.js`）を編集して「保存」し、`git add` と `git commit` で変更履歴をリポジトリに刻みましょう。',
  clearSummary:
    '編集（Working Tree）→ ステージング（git add）→ コミット（git commit）という Git の基本3ステップを習得しました！',
  hints: [
    'ステップ1: Code タブで `README.md` を少し書き換えて、緑色の「保存」ボタンを押しましょう。',
    'ステップ2: ターミナルで `git add .`（または `git add README.md`）を実行してステージングします。',
    'ステップ3: `git commit -m "docs: READMEを更新"` を実行するとクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'hello-git',
      initialMessage: 'chore: プロジェクトを初期化',
      files: {
        'README.md':
          '# Hello GitRole Quest\n\nGit の基本操作を体験するリポジトリです。\n\n- TODO: ここに自分の学習目標を書いて保存しよう！\n',
        'greeting.js': 'export function greet(name) {\n  return `こんにちは、${name}さん！`;\n}\n',
      },
    }),
  getQuickChips: (state) => {
    const st = getWorkingTreeStatus(state);
    if (st.staged.length > 0) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git diff --staged', command: 'git diff --staged', executeImmediately: true },
        { label: 'git commit -m "docs: READMEを更新"', command: 'git commit -m "docs: READMEを更新"', executeImmediately: false },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git diff', command: 'git diff', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m ""', command: 'git commit -m ""', executeImmediately: false },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const mainHash = state.branches['main'];
    const st = getWorkingTreeStatus(state);
    const hasNewCommit = Boolean(
      rootHash && mainHash && mainHash !== rootHash && isAncestor(state.commits, rootHash, mainHash),
    );
    const hasEdited =
      hasNewCommit || st.unstaged.length > 0 || st.staged.length > 0 || st.untracked.length > 0;
    const hasStaged = hasNewCommit || st.staged.length > 0;

    const items: StageCheckItem[] = [
      { id: 'edit', label: 'Code タブでファイルを編集して保存する', done: hasEdited },
      { id: 'add', label: 'git add で変更をステージングする', done: hasStaged },
      {
        id: 'commit',
        label: 'git commit -m "..." でコミットを完了する（未コミット残なし）',
        done: hasNewCommit && st.isClean,
      },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_1_2: StageDefinition = {
  id: '1-2',
  code: '1-2',
  worldId: 1,
  stepInWorld: 2,
  number: 2,
  difficulty: 2,
  title: '差分確認と不要変更の取り消し',
  subtitle: 'git diff で変更を見極め、不要なデバッグ行を git restore で取り消そう',
  role: 'solo',
  xpReward: 100,
  repoName: 'clean-commit',
  defaultTab: 'code',
  commandsLearned: ['git diff', 'git restore', 'git add <file>'],
  story:
    'すでに手元で2つのファイル（`price.js` と `debug.js`）が変更されています。`git diff` で中身を確認すると、`price.js` は正しい消費税計算の修正ですが、`debug.js` には不要な `DEBUG_TEST_LOG` が混入しています！`git restore debug.js` で不要変更を取り消し、`price.js` だけをコミットしましょう。',
  clearSummary:
    '何でも `git add .` するのではなく、`git diff` で差分を確認し、不要な変更を `git restore` で安全に取り消すプロの基本習慣を身につけました！',
  hints: [
    'ステップ1: ターミナルで `git diff` を実行して、`price.js` と `debug.js` の変更内容を見比べましょう。',
    'ステップ2: `git restore debug.js` を実行すると、`debug.js` の不要なデバッグ出力が元の状態に戻ります。',
    'ステップ3: `git add price.js` → `git commit -m "fix: 税込価格の計算を追加"` を実行すればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'clean-commit',
      initialMessage: 'chore: 価格計算モジュールを初期化',
      files: {
        'price.js': 'export function calcTotal(price) {\n  return price;\n}\n',
        'debug.js': 'export const LOG_LEVEL = "warn";\n',
      },
    });
    // すでに2ファイルが編集済みの状態からスタート
    repo = writeWorkingFile(
      repo,
      'price.js',
      'export function calcTotal(price) {\n  return Math.round(price * 1.1);\n}\n',
    );
    repo = writeWorkingFile(
      repo,
      'debug.js',
      'export const LOG_LEVEL = "warn";\nconsole.log("DEBUG_TEST_LOG: 消し忘れデバッグ出力");\n',
    );
    return repo;
  },
  getQuickChips: (state) => {
    const debugHasJunk = (state.workingDir['debug.js'] ?? '').includes('DEBUG_TEST_LOG');
    if (debugHasJunk) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git diff', command: 'git diff', executeImmediately: true },
        { label: 'git restore debug.js', command: 'git restore debug.js', executeImmediately: true },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git add price.js', command: 'git add price.js', executeImmediately: true },
      { label: 'git commit -m "fix: 税込計算を実装"', command: 'git commit -m "fix: 税込計算を実装"', executeImmediately: false },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const mainHash = state.branches['main'];
    const mainTree = mainHash ? state.commits[mainHash]?.tree ?? {} : {};
    const st = getWorkingTreeStatus(state);

    const debugRestored = !(state.workingDir['debug.js'] ?? '').includes('DEBUG_TEST_LOG');
    const priceCommitted = Boolean(
      rootHash &&
        mainHash &&
        mainHash !== rootHash &&
        (mainTree['price.js'] ?? '').includes('1.1') &&
        !(mainTree['debug.js'] ?? '').includes('DEBUG_TEST_LOG'),
    );

    const items: StageCheckItem[] = [
      { id: 'restore', label: 'git restore debug.js で不要なデバッグ出力を取り消す', done: debugRestored },
      { id: 'commit', label: 'price.js の修正だけをコミットする', done: priceCommitted },
      { id: 'clean', label: 'ワーキングツリーをクリーンな状態にする', done: priceCommitted && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_1_3: StageDefinition = {
  id: '1-3',
  code: '1-3',
  worldId: 1,
  stepInWorld: 3,
  number: 3,
  difficulty: 3,
  isBoss: true,
  title: '新規ファイルと「1コミット1目的」整理',
  subtitle: '新規ファイル追加と既存ドキュメント更新を2つの独立したコミットに分けよう',
  role: 'solo',
  xpReward: 120,
  repoName: 'docs-craft',
  defaultTab: 'code',
  commandsLearned: ['新規ファイル作成', 'git add <file>', '複数コミット整理'],
  story:
    'World 1 の総仕上げ！実務では変更の種類ごとにコミットを分けると履歴が読みやすくなります。① Code タブの「新規ファイル」から `CHANGELOG.md` を作成してコミットし、② `README.md` も更新して別のコミットとして記録しましょう（合計2コミット追加）。',
  clearSummary:
    '新規ファイルの追跡（Untracked → Staged → Committed）と「1コミット1目的」の履歴整理をマスターし、World 1 を制覇しました！',
  hints: [
    'ステップ1: Code タブ右上の「新規ファイル」ボタンで `CHANGELOG.md` を作成し、内容を書いて保存 → `git add CHANGELOG.md` → `git commit -m "docs: CHANGELOGを追加"`。',
    'ステップ2: 続けて `README.md` を編集・保存 → `git add README.md` → `git commit -m "docs: READMEを更新"` を実行します。',
    'ステップ3: `git log --oneline` で初期コミットに加えて2件以上のコミットが綺麗に積まれていればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'docs-craft',
      initialMessage: 'chore: ドキュメントリポジトリを作成',
      files: {
        'README.md': '# Docs Craft\n\nプロジェクトの概要をここに追記してください。\n',
      },
    }),
  getQuickChips: (state) => {
    const hasChangelog = state.workingDir['CHANGELOG.md'] !== undefined;
    if (!hasChangelog) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git add CHANGELOG.md', command: 'git add CHANGELOG.md', executeImmediately: true },
      { label: 'git add README.md', command: 'git add README.md', executeImmediately: true },
      { label: 'git commit -m "docs: "', command: 'git commit -m "docs: "', executeImmediately: false },
      { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const rootReadme = rootHash ? state.commits[rootHash]?.tree['README.md'] ?? '' : '';
    const mainHash = state.branches['main'];
    const mainTree = mainHash ? state.commits[mainHash]?.tree ?? {} : {};
    const st = getWorkingTreeStatus(state);
    const commitCount = countCommitsFromRoot(state, mainHash);

    const hasChangelogCommitted = mainTree['CHANGELOG.md'] !== undefined;
    const hasReadmeUpdated = mainTree['README.md'] !== rootReadme;
    const hasTwoNewCommits = commitCount >= 3; // 初期1件 + 新規2件以上

    const items: StageCheckItem[] = [
      { id: 'changelog', label: '新規ファイル CHANGELOG.md を作成してコミットする', done: hasChangelogCommitted },
      { id: 'readme', label: 'README.md を更新してコミットする', done: hasReadmeUpdated },
      {
        id: 'two-commits',
        label: '2回以上のコミットに分けて記録し、クリーン状態にする',
        done: hasTwoNewCommits && st.isClean,
      },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/* ============================================================================
 * World 2: ブランチ戦略と統合（個人開発ロール）
 * ============================================================================ */

const STAGE_2_1: StageDefinition = {
  id: '2-1',
  code: '2-1',
  worldId: 2,
  stepInWorld: 1,
  number: 4,
  difficulty: 1,
  title: 'ブランチ作成とFast-Forwardマージ',
  subtitle: '新ブランチで機能を開発し、main ブランチへ安全に統合しよう',
  role: 'solo',
  xpReward: 130,
  repoName: 'feature-lab',
  defaultTab: 'code',
  commandsLearned: ['git switch -c', 'git switch main', 'git merge'],
  story:
    'World 2 はブランチ運用！`main` を直接変更せず、`git switch -c feature/greeting` で作業ブランチを作って `app.ts` を編集・コミットし、`main` へ戻って Fast-Forward マージを行いましょう。',
  clearSummary:
    '作業ブランチを分けて開発し、`main` へ安全に統合する Fast-Forward マージの基本を習得しました！',
  hints: [
    'ステップ1: `git switch -c feature/greeting` を実行して新ブランチを作成・移動します。',
    'ステップ2: Code タブで `app.ts` を編集・保存 → `git add .` → `git commit -m "feat: 挨拶を更新"`。',
    'ステップ3: `git switch main` → `git merge feature/greeting` で統合すればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'feature-lab',
      initialMessage: 'chore: 初期アプリをセットアップ',
      files: {
        'app.ts':
          'export const APP_NAME = "Feature Lab";\n\nexport function getGreeting(): string {\n  return "ようこそ！";\n}\n',
        'README.md': '# Feature Lab\n\n新ブランチを作成して app.ts を編集し、main へマージしましょう。\n',
      },
    }),
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    const featureBranches = Object.keys(state.branches).filter((b) => b !== 'main');
    const targetFeature = featureBranches[0] ?? 'feature/greeting';
    if (current === 'main' && featureBranches.length === 0) {
      return [
        { label: 'git switch -c feature/greeting', command: 'git switch -c feature/greeting', executeImmediately: true },
        { label: 'git branch', command: 'git branch', executeImmediately: true },
      ];
    }
    if (current !== 'main') {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "feat: 挨拶を更新"', command: 'git commit -m "feat: 挨拶を更新"', executeImmediately: false },
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
      ];
    }
    return [
      { label: `git merge ${targetFeature}`, command: `git merge ${targetFeature}`, executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const current = getCurrentBranch(state);
    const st = getWorkingTreeStatus(state);
    const featureBranches = Object.keys(state.branches).filter((b) => b !== 'main');
    const advanced = featureBranches.filter((b) => rootHash && state.branches[b] !== rootHash);
    const mainHash = state.branches['main'];
    const mergedIntoMain = Boolean(
      current === 'main' &&
        st.isClean &&
        mainHash &&
        advanced.some((b) => isAncestor(state.commits, state.branches[b], mainHash)),
    );

    const items: StageCheckItem[] = [
      { id: 'branch', label: 'main 以外の作業ブランチを作成する（git switch -c）', done: featureBranches.length > 0 },
      { id: 'commit', label: '作業ブランチで変更をコミットする', done: advanced.length > 0 },
      { id: 'merge', label: 'main に切り替えて作業ブランチをマージする', done: mergedIntoMain },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_2_2: StageDefinition = {
  id: '2-2',
  code: '2-2',
  worldId: 2,
  stepInWorld: 2,
  number: 5,
  difficulty: 2,
  title: '枝分かれ開発と3-wayマージ',
  subtitle: '並行して進んだ2つのブランチを統合し、2親のマージコミットを作ろう',
  role: 'solo',
  xpReward: 150,
  repoName: 'parallel-ui',
  defaultTab: 'code',
  commandsLearned: ['git switch', '3-way git merge', 'Commits DAG確認'],
  story:
    'すでに `main`（`header.ts` を追加済み）と `feature/footer`（`footer.ts` を追加済み）の2ブランチが枝分かれしています！まず `git switch feature/footer` で `footer.ts` に著作権表示などを追記してコミットし、その後 `main` へ戻って `git merge feature/footer` で3-wayマージを完成させましょう。',
  clearSummary:
    'Fast-Forwardできない枝分かれ履歴を3-wayマージで合流し、2つの親を持つマージコミットをDAGに記録しました！Commits タブで菱形のグラフを見てみましょう。',
  hints: [
    'ステップ1: `git switch feature/footer` でフッター作業ブランチへ移動します。',
    'ステップ2: Code タブで `footer.ts` を少し編集・保存 → `git add .` → `git commit -m "feat: フッター文言を仕上げる"`。',
    'ステップ3: `git switch main` → `git merge feature/footer` を実行すると、3-wayマージコミットが作られてクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'parallel-ui',
      initialMessage: 'chore: レイアウト土台を作成',
      files: {
        'index.ts': 'export const SITE = "Parallel UI";\n',
      },
    });
    // feature/footer ブランチを作成して footer.ts を追加
    repo = executeCommand(repo, 'git switch -c feature/footer', 'teammate-ui').state;
    repo = writeWorkingFile(
      repo,
      'footer.ts',
      'export const FOOTER_TEXT = "GitRole Footer";\n',
    );
    repo = executeCommand(repo, 'git add .', 'teammate-ui').state;
    repo = executeCommand(repo, 'git commit -m "feat: footerコンポーネントを追加"', 'teammate-ui').state;

    // main に戻って別ファイル header.ts を追加（枝分かれ完成！）
    repo = executeCommand(repo, 'git switch main', 'teammate-ui').state;
    repo = writeWorkingFile(
      repo,
      'header.ts',
      'export const HEADER_TITLE = "GitRole Header";\n',
    );
    repo = executeCommand(repo, 'git add .', 'teammate-ui').state;
    repo = executeCommand(repo, 'git commit -m "feat: headerコンポーネントを追加"', 'teammate-ui').state;
    return repo;
  },
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    if (current === 'feature/footer') {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "feat: フッター文言を更新"', command: 'git commit -m "feat: フッター文言を更新"', executeImmediately: false },
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
      ];
    }
    return [
      { label: 'git switch feature/footer', command: 'git switch feature/footer', executeImmediately: true },
      { label: 'git merge feature/footer', command: 'git merge feature/footer', executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const current = getCurrentBranch(state);
    const st = getWorkingTreeStatus(state);
    const footerTip = state.branches['feature/footer'];
    const mainTip = state.branches['main'];
    const footerCommitCount = countCommitsFromRoot(state, footerTip);
    const addedFooterCommit = footerCommitCount >= 3; // root + initial footer + player's commit
    const mainCommit = mainTip ? state.commits[mainTip] : undefined;
    const has3WayMerge = Boolean(
      mainCommit &&
        mainCommit.parents.length >= 2 &&
        footerTip &&
        isAncestor(state.commits, footerTip, mainTip) &&
        mainCommit.tree['header.ts'] !== undefined &&
        mainCommit.tree['footer.ts'] !== undefined,
    );

    const items: StageCheckItem[] = [
      { id: 'footer-commit', label: 'feature/footer ブランチで footer.ts を更新・コミットする', done: addedFooterCommit },
      { id: 'merge-3way', label: 'main へ切り替えて git merge feature/footer で3-wayマージする', done: current === 'main' && has3WayMerge && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_2_3: StageDefinition = {
  id: '2-3',
  code: '2-3',
  worldId: 2,
  stepInWorld: 3,
  number: 6,
  difficulty: 3,
  isBoss: true,
  title: '緊急ホットフィックスとブランチ後片付け',
  subtitle: 'hotfixブランチで消費税率バグを修正・マージし、不要ブランチを -d で削除しよう',
  role: 'solo',
  xpReward: 170,
  repoName: 'billing-core',
  defaultTab: 'code',
  commandsLearned: ['git switch -c hotfix/...', 'git merge', 'git branch -d'],
  story:
    'World 2 ボス戦！本番コード `tax.ts` の税率が `0.08` のままになっているバグが見つかりました。緊急ブランチ（例: `hotfix/tax-rate`）を作成して `0.10` に修正＆コミット → `main` へマージ → 最後にマージ済みの不要ブランチを `git branch -d` で綺麗に削除しましょう！',
  clearSummary:
    'ホットフィックスの作成→マージ→`git branch -d` による後片付けまで一貫して実行し、World 2 を完全攻略しました！',
  hints: [
    'ステップ1: `git switch -c hotfix/tax-rate` を実行して修正用ブランチを作ります。',
    'ステップ2: Code タブで `tax.ts` の `0.08` を `0.10` に変更して保存 → `git add .` → `git commit -m "fix: 税率を10%に修正"`。',
    'ステップ3: `git switch main` → `git merge hotfix/tax-rate` → `git branch -d hotfix/tax-rate` で不要ブランチを削除すればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'billing-core',
      initialMessage: 'chore: 課金計算コアを初期化',
      files: {
        'tax.ts': '// 消費税率（バグ: 10% = 0.10 に修正が必要！）\nexport const TAX_RATE = 0.08;\n',
        'README.md': '# Billing Core\n\nhotfix ブランチで税率バグを修正し、main へマージ後にブランチを削除してください。\n',
      },
    }),
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    const others = Object.keys(state.branches).filter((b) => b !== 'main');
    const target = others[0] ?? 'hotfix/tax-rate';
    if (current === 'main' && others.length === 0) {
      return [
        { label: 'git switch -c hotfix/tax-rate', command: 'git switch -c hotfix/tax-rate', executeImmediately: true },
        { label: 'git branch', command: 'git branch', executeImmediately: true },
      ];
    }
    if (current !== 'main') {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "fix: 税率を0.10へ修正"', command: 'git commit -m "fix: 税率を0.10へ修正"', executeImmediately: false },
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
      ];
    }
    const mainFixed = (state.commits[state.branches['main']]?.tree['tax.ts'] ?? '').includes('0.10');
    if (mainFixed && others.length > 0) {
      return [
        { label: `git branch -d ${target}`, command: `git branch -d ${target}`, executeImmediately: true },
        { label: 'git branch', command: 'git branch', executeImmediately: true },
      ];
    }
    return [
      { label: `git merge ${target}`, command: `git merge ${target}`, executeImmediately: true },
      { label: `git branch -d ${target}`, command: `git branch -d ${target}`, executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const current = getCurrentBranch(state);
    const st = getWorkingTreeStatus(state);
    const mainHash = state.branches['main'];
    const mainTax = mainHash ? state.commits[mainHash]?.tree['tax.ts'] ?? '' : '';
    const fixedOnMain = mainTax.includes('0.10') && !mainTax.includes('0.08');
    const createdAnyOtherBranch =
      Object.keys(state.branches).some((b) => b !== 'main') || state.deletedBranches.length > 0;
    const cleanedUpBranch =
      state.deletedBranches.length > 0 && Object.keys(state.branches).every((b) => b === 'main');

    const items: StageCheckItem[] = [
      { id: 'hotfix', label: 'hotfix 用ブランチを作成して tax.ts を 0.10 に修正・コミットする', done: createdAnyOtherBranch && (fixedOnMain || (state.workingDir['tax.ts'] ?? '').includes('0.10')) },
      { id: 'merge', label: 'main へ切り替えて修正をマージする', done: current === 'main' && fixedOnMain && st.isClean },
      { id: 'delete', label: 'マージ済みの作業ブランチを git branch -d で削除する', done: current === 'main' && fixedOnMain && cleanedUpBranch && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/* ============================================================================
 * World 3: 開発者ロール — リモート連携とPR往復（開発者ロール）
 * ============================================================================ */

const STAGE_3_1: StageDefinition = {
  id: '3-1',
  code: '3-1',
  worldId: 3,
  stepInWorld: 1,
  number: 7,
  difficulty: 1,
  title: '初PushとPull Request作成',
  subtitle: '開発者ロールとしてブランチをPushし、最初のPRをマージしてもらおう',
  role: 'developer',
  xpReward: 180,
  repoName: 'profile-web',
  defaultTab: 'code',
  commandsLearned: ['git push -u origin', 'New pull request'],
  story:
    'ここから「開発者ロール（PRを送る側）」に挑戦！開発者には `main` へのマージ権限がありません。新ブランチで `profile.ts` を編集・コミットし、`git push -u origin <ブランチ名>` で送信後、Pull requests タブから PR を作成しましょう。管理者Botが内容を確認してマージしてくれます！',
  clearSummary:
    '開発者ロールとしてリモートブランチへ Push し、Pull Request を通じて管理者へマージを依頼する基本ワークフローを体験しました！',
  hints: [
    'ステップ1: `git switch -c feature/profile` → Code タブで `profile.ts` を編集・保存 → `git add .` → `git commit -m "feat: プロフィールを更新"`。',
    'ステップ2: `git push -u origin feature/profile` でリモート（origin）へブランチを送信します。',
    'ステップ3: Pull requests タブで「New pull request」を押し、PRを作成すると管理者Botが承認＆自動マージしてくれます！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'profile-web',
      initialMessage: 'chore: プロフィールサイトを初期化',
      files: {
        'profile.ts':
          'export const DEVELOPER_NAME = "あなたの名前";\nexport const FAVORITE_TOOL = "Git";\n',
        'README.md': '# Profile Web\n\nブランチを切って profile.ts を更新し、Push して PR を作成してください。\n',
      },
    }),
  getQuickChips: (state) => {
    const current = getCurrentBranch(state) ?? 'main';
    if (current === 'main') {
      return [
        { label: 'git switch -c feature/profile', command: 'git switch -c feature/profile', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "feat: プロフィールを更新"', command: 'git commit -m "feat: プロフィールを更新"', executeImmediately: false },
      { label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true },
    ];
  },
  onPrCreated: (state, runtime, prNumber) => {
    const approveRes = addPullRequestReview(state, prNumber, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! 初めての Pull Request ありがとうございます。内容を確認したので管理者権限で `main` へマージします！',
    });
    if (!approveRes.ok) return null;
    const mergeRes = mergePullRequest(approveRes.state, prNumber, 'reviewer-bot', '管理者Bot');
    if (!mergeRes.ok) return null;
    return {
      state: mergeRes.state,
      runtime,
      notifications: [
        {
          title: '管理者BotがPRを承認＆マージしました！',
          body: `PR #${prNumber} が無事に origin/main へマージされました。`,
          tone: 'success',
        },
      ],
      terminalLines: [
        { text: `🤖 [reviewer-bot] PR #${prNumber} を LGTM 承認し、main へ自動マージしました！`, tone: 'success' },
      ],
      focusPrNumber: prNumber,
    };
  },
  evaluate: (state) => {
    const pushed = Object.keys(state.remote.branches).some((b) => b !== 'main');
    const hasPr = state.remote.pullRequests.length > 0;
    const merged = state.remote.pullRequests.some((p) => p.status === 'merged');
    const items: StageCheckItem[] = [
      { id: 'push', label: '作業ブランチで変更をコミットし git push する', done: pushed },
      { id: 'pr', label: 'Pull requests タブで PR を作成する', done: hasPr },
      { id: 'merged', label: '管理者Botによって PR が main へマージされる', done: merged },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_3_2: StageDefinition = {
  id: '3-2',
  code: '3-2',
  worldId: 3,
  stepInWorld: 2,
  number: 8,
  difficulty: 2,
  title: 'レビュー差し戻しと追加Push往復',
  subtitle: '管理者Botからの「v1を追加して」の差し戻しに対応し、再Pushでマージを勝ち取ろう',
  role: 'developer',
  xpReward: 210,
  repoName: 'api-service',
  defaultTab: 'code',
  commandsLearned: ['git push', 'Request changes対応', '追加コミット'],
  story:
    '実務のPRでは一発承認されないこともよくあります。新ブランチで `api.ts` の `/users` を `/api/users` 等に変更して Push ＆ PR作成しましょう。管理者Botが「`v1` を追加してください」と差し戻してくるので、同じブランチに追加コミット＆再Pushで対応してください！',
  clearSummary:
    '開発者として差し戻し（Request changes）を受け止め、同一ブランチに追加コミット＆再PushしてPRを更新する実務サイクルを完遂しました！',
  hints: [
    'ステップ1: `git switch -c feature/api-path` → `api.ts` を編集・保存 → `git add .` → `git commit -m "feat: APIパス変更"` → `git push -u origin feature/api-path`。',
    'ステップ2: Pull requests タブから PR を作成すると、管理者Botが「`v1` を追加して」と差し戻します。',
    'ステップ3: `api.ts` を `/api/v1/users` 等に修正・保存 → `git add .` → `git commit -m "fix: パスにv1を追加"` → `git push` を実行すると自動マージされます！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'api-service',
      initialMessage: 'chore: APIサービスの初期構成',
      files: {
        'api.ts':
          '// ユーザー一覧エンドポイント設定\nexport const API_ENDPOINT = "/users";\n\nexport function fetchUsersUrl(): string {\n  return API_ENDPOINT;\n}\n',
        'README.md':
          '# API Service\n\n新ブランチで api.ts を編集して PR を作成し、管理者Botのレビュー差し戻しに対応しましょう。\n',
      },
    }),
  getQuickChips: (state) => {
    const current = getCurrentBranch(state) ?? 'main';
    const needsFix = state.remote.pullRequests.some(
      (p) => p.status === 'open' && p.reviewState === 'changes_requested',
    );
    if (current === 'main') {
      return [
        { label: 'git switch -c feature/api-path', command: 'git switch -c feature/api-path', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (needsFix) {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "fix: パスにv1を追加"', command: 'git commit -m "fix: パスにv1を追加"', executeImmediately: false },
        { label: 'git push', command: 'git push', executeImmediately: true },
      ];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "feat: APIパスを更新"', command: 'git commit -m "feat: APIパスを更新"', executeImmediately: false },
      { label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true },
    ];
  },
  onPrCreated: (state, runtime, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr || pr.everRequestedChanges) return null;

    const headHash = state.remote.branches[pr.headBranch];
    const headTree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};
    const alreadyHasV1 = /v1/i.test(headTree['api.ts'] ?? '');

    const reviewBody = alreadyHasV1
      ? 'PR作成ありがとうございます！すでに `v1` が含まれていますね。レビュー往復の練習として、`api.ts` に `export const API_VERSION = "v1";` も追記して追加コミット＆再Pushをお願いします！'
      : 'PRありがとうございます！APIのバージョニング規約に合わせて、エンドポイントに **`v1`** を追加してください（例: `export const API_ENDPOINT = "/api/v1/users";`）。修正したら同じブランチに追加コミット＆再Pushをお願いします！';

    const reviewRes = addPullRequestReview(state, prNumber, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'changes_requested',
      body: reviewBody,
    });
    if (!reviewRes.ok) return null;

    return {
      state: reviewRes.state,
      runtime: { ...runtime, stage32RejectedAtHash: headHash },
      notifications: [
        {
          title: '管理者Bot（reviewer-bot）が差し戻しました',
          body: `PR #${prNumber} に「v1 を追加して再Pushしてください」とレビューが届きました。`,
          tone: 'warning',
        },
      ],
      terminalLines: [
        {
          text: `🤖 [reviewer-bot] PR #${prNumber} に Request changes を送信: 「api.ts に v1 を追加して再Pushしてください」`,
          tone: 'warning',
        },
      ],
      focusPrNumber: prNumber,
    };
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action !== 'push' || result.exitCode !== 0 || !result.meta?.branch) return null;
    const pushedBranch = result.meta.branch;
    const pushedHash = state.remote.branches[pushedBranch];
    const pr = state.remote.pullRequests.find(
      (p) => p.status === 'open' && p.headBranch === pushedBranch && p.everRequestedChanges,
    );
    if (!pr || !pushedHash) return null;
    if (runtime.stage32RejectedAtHash && pushedHash === runtime.stage32RejectedAtHash) return null;

    const tree = state.remote.commits[pushedHash]?.tree ?? {};
    const codeText = Object.entries(tree)
      .filter(([name]) => name !== 'README.md')
      .map(([, body]) => body)
      .join('\n');

    if (!/v1/i.test(codeText)) {
      const commentRes = addPullRequestReview(state, pr.number, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        body: '再Pushを確認しましたが、`api.ts` にまだ `v1` が見つかりませんでした。`/api/v1/users` のように `v1` を追記して再コミット＆再Pushをお願いします！',
      });
      if (!commentRes.ok) return null;
      return {
        state: commentRes.state,
        runtime,
        notifications: [
          {
            title: '管理者Botから再確認コメント',
            body: 'api.ts に「v1」が見つかりませんでした。追記して再Pushしてください。',
            tone: 'warning',
          },
        ],
      };
    }

    const approveRes = addPullRequestReview(state, pr.number, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! `v1` の対応を確認しました。管理者権限で `main` ブランチへ自動マージします！',
    });
    if (!approveRes.ok) return null;
    const mergeRes = mergePullRequest(approveRes.state, pr.number, 'reviewer-bot', '管理者Bot');
    if (!mergeRes.ok) return null;

    return {
      state: mergeRes.state,
      runtime,
      notifications: [
        {
          title: '管理者BotがPRを承認＆自動マージしました！',
          body: `PR #${pr.number} が main へ統合されました！`,
          tone: 'success',
        },
      ],
      terminalLines: [
        { text: `🤖 [reviewer-bot] LGTM! PR #${pr.number} を承認し、origin/main へ自動マージしました！`, tone: 'success' },
      ],
      switchTab: 'pulls',
      focusPrNumber: pr.number,
    };
  },
  evaluate: (state) => {
    const hasPushedBranch = Object.keys(state.remote.branches).some((b) => b !== 'main');
    const prs = state.remote.pullRequests;
    const reviewedPr = prs.find((p) => p.everRequestedChanges);
    const mergedPr = prs.find((p) => p.everRequestedChanges && p.status === 'merged');
    const remoteMainHash = state.remote.branches['main'];
    const remoteMainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const mainHasV1 = Object.entries(remoteMainTree)
      .filter(([name]) => name !== 'README.md')
      .some(([, content]) => /v1/i.test(content));

    const items: StageCheckItem[] = [
      { id: 'push', label: '作業ブランチで変更をコミットして git push する', done: hasPushedBranch },
      { id: 'pr', label: 'Pull requests タブで PR を作成する', done: prs.length > 0 },
      { id: 'fix', label: '管理者Botの差し戻し（v1を追加）を受けて修正＆再Pushする', done: Boolean(reviewedPr && (mergedPr || mainHasV1)) },
      { id: 'merged', label: '管理者Botによる承認・自動マージが完了する', done: Boolean(mergedPr && mainHasV1) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_3_3: StageDefinition = {
  id: '3-3',
  code: '3-3',
  worldId: 3,
  stepInWorld: 3,
  number: 9,
  difficulty: 3,
  isBoss: true,
  title: 'git stash で作業退避＆PR緊急修正',
  subtitle: '作業途中の変更を stash で退避してPRを修正Pushし、終わったら stash pop で復元しよう',
  role: 'developer',
  xpReward: 240,
  repoName: 'badge-kit',
  defaultTab: 'code',
  commandsLearned: ['git stash', 'git switch', 'git push', 'git stash pop'],
  story:
    'World 3 ボス戦！現在 `main` で `memo.md` を書きかけ（未コミット）の途中ですが、すでに出していた PR #1（`feature/ui-badge`）に管理者Botから「`badge.ts` の `"BETA"` を `"STABLE"` に直して再Pushして！」と差し戻しが届きました。① `git stash` で書きかけメモを退避 → ② `feature/ui-badge` へ切り替えて修正・コミット＆再Push → ③ `main` に戻り `git stash pop` でメモを復元しましょう！',
  clearSummary:
    '割り込み対応の切り札 `git stash` / `git stash pop` を駆使して、作業中ファイルを失わずにPR差し戻しを解決し、World 3 を完全制覇しました！',
  hints: [
    'ステップ1: `git stash` を実行して、`memo.md` の作業中変更を一時退避します（Codeタブに「Stash 退避中」と表示されます）。',
    'ステップ2: `git switch feature/ui-badge` → Code タブで `badge.ts` の `"BETA"` を `"STABLE"` に書き換えて保存 → `git add .` → `git commit -m "fix: STABLEに変更"` → `git push`（管理者Botが自動マージします！）。',
    'ステップ3: `git switch main` → `git stash pop` で退避した `memo.md` を復元すればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'badge-kit',
      initialMessage: 'chore: UIバッジキットを初期化',
      files: {
        'badge.ts': 'export const BADGE_LABEL = "ALPHA";\n',
        'memo.md': '# 開発メモ\n\n- 設計ノート\n',
      },
    });
    // feature/ui-badge ブランチを作って BETA に更新＆Push＆PR作成＆差し戻し済み状態にする
    repo = executeCommand(repo, 'git switch -c feature/ui-badge').state;
    repo = writeWorkingFile(repo, 'badge.ts', 'export const BADGE_LABEL = "BETA";\n');
    repo = writeWorkingFile(repo, 'memo.md', '# 開発メモ（feature/ui-badge）\n\n- バッジ実装メモ\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: BETAバッジを追加"').state;
    repo = executeCommand(repo, 'git push -u origin feature/ui-badge').state;

    const prRes = createPullRequest(repo, {
      title: 'feat: リリースバッジ表示を追加',
      description: 'badge.ts のラベルを更新しました。レビューお願いします！',
      baseBranch: 'main',
      headBranch: 'feature/ui-badge',
      author: 'you',
    });
    if (prRes.ok) {
      repo = prRes.state;
      const rev = addPullRequestReview(repo, prRes.pr.number, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'changes_requested',
        body: 'リリース版として公開するため、`badge.ts` の `"BETA"` を **`"STABLE"`** に変更して再Pushをお願いします！',
      });
      if (rev.ok) repo = rev.state;
    }

    // main に戻り、未コミットの書きかけ作業（memo.md）を残す（そのまま switch すると衝突警告が出る！）
    repo = executeCommand(repo, 'git switch main').state;
    repo = writeWorkingFile(
      repo,
      'memo.md',
      '# 開発メモ\n\n- 設計ノート\n- WIP: 次期ダークテーマのアイデア（消したくない書きかけ！）\n',
    );
    return repo;
  },
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    const prMerged = state.remote.pullRequests.some((p) => p.status === 'merged');
    if (state.stashUsedCount === 0) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git stash', command: 'git stash', executeImmediately: true },
        { label: 'git stash list', command: 'git stash list', executeImmediately: true },
      ];
    }
    if (current === 'main' && !prMerged) {
      return [
        { label: 'git switch feature/ui-badge', command: 'git switch feature/ui-badge', executeImmediately: true },
        { label: 'git stash list', command: 'git stash list', executeImmediately: true },
      ];
    }
    if (current === 'feature/ui-badge' && !prMerged) {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "fix: ラベルをSTABLEに変更"', command: 'git commit -m "fix: ラベルをSTABLEに変更"', executeImmediately: false },
        { label: 'git push', command: 'git push', executeImmediately: true },
      ];
    }
    if (current !== 'main' && prMerged) {
      return [
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
        { label: 'git stash list', command: 'git stash list', executeImmediately: true },
      ];
    }
    return [
      { label: 'git stash pop', command: 'git stash pop', executeImmediately: true },
      { label: 'git status', command: 'git status', executeImmediately: true },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action !== 'push' || result.exitCode !== 0 || result.meta?.branch !== 'feature/ui-badge') {
      return null;
    }
    const pr = state.remote.pullRequests.find(
      (p) => p.status === 'open' && p.headBranch === 'feature/ui-badge',
    );
    if (!pr) return null;
    const headHash = state.remote.branches['feature/ui-badge'];
    const badgeContent = headHash ? state.remote.commits[headHash]?.tree['badge.ts'] ?? '' : '';
    if (!badgeContent.includes('STABLE')) {
      const comment = addPullRequestReview(state, pr.number, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        body: 'まだ `badge.ts` に `"STABLE"` が含まれていません。修正して再Pushしてください！',
      });
      if (!comment.ok) return null;
      return {
        state: comment.state,
        runtime,
        notifications: [
          { title: '管理者Botからの確認', body: 'badge.ts に "STABLE" を設定して再Pushしてください。', tone: 'warning' },
        ],
      };
    }

    const approve = addPullRequestReview(state, pr.number, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! `"STABLE"` への変更を確認しました。自動マージします！あとは `main` に戻って `git stash pop` で作業メモを復元してください。',
    });
    if (!approve.ok) return null;
    const merged = mergePullRequest(approve.state, pr.number, 'reviewer-bot', '管理者Bot');
    if (!merged.ok) return null;

    return {
      state: merged.state,
      runtime,
      notifications: [
        {
          title: 'PR #1 が自動マージされました！',
          body: 'あとは `git switch main` → `git stash pop` で退避していたメモを復元しましょう！',
          tone: 'success',
        },
      ],
      terminalLines: [
        { text: '🤖 [reviewer-bot] PR #1 を承認＆マージしました！main に戻って git stash pop で復元しましょう。', tone: 'success' },
      ],
    };
  },
  evaluate: (state) => {
    const usedStash = state.stashUsedCount > 0;
    const prMerged = state.remote.pullRequests.some(
      (p) => p.headBranch === 'feature/ui-badge' && p.status === 'merged',
    );
    const remoteMainHash = state.remote.branches['main'];
    const mainHasStable = (
      remoteMainHash ? state.remote.commits[remoteMainHash]?.tree['badge.ts'] ?? '' : ''
    ).includes('STABLE');
    const poppedBack =
      usedStash &&
      state.stashes.length === 0 &&
      getCurrentBranch(state) === 'main' &&
      (state.workingDir['memo.md'] ?? '').includes('WIP:');

    const items: StageCheckItem[] = [
      { id: 'stash', label: 'git stash で書きかけの memo.md を一時退避する', done: usedStash },
      { id: 'fix-push', label: 'feature/ui-badge で badge.ts を STABLE に修正＆再Pushする', done: prMerged && mainHasStable },
      { id: 'pop', label: 'main に戻り git stash pop で書きかけメモを復元する', done: poppedBack && prMerged && mainHasStable },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/* ============================================================================
 * World 4: 管理者ロール — コードレビューとリポジトリ保護（管理者ロール）
 * ============================================================================ */

const STAGE_4_1: StageDefinition = {
  id: '4-1',
  code: '4-1',
  worldId: 4,
  stepInWorld: 1,
  number: 10,
  difficulty: 1,
  title: 'はじめてのPRレビュー＆マージ',
  subtitle: '管理者ロールに切り替え、届いたPRの差分を精査して安全にマージしよう',
  role: 'maintainer',
  xpReward: 180,
  repoName: 'docs-portal',
  defaultTab: 'pulls',
  commandsLearned: ['Files changed確認', 'Merge pull request'],
  story:
    'World 4 からは「管理者ロール（守る側）」へ役割チェンジ！開発者 `dev-hanako` から PR #1 が届いています。必ず `Files changed` タブで行番号付きの Unified Diff を確認し、問題がなければ `Merge pull request` で `main` へ取り込みましょう。',
  clearSummary:
    '管理者として PR の差分（Files changed）を読み取り、安全性を確認してからマージする基本レビュー操作を習得しました！',
  hints: [
    'ステップ1: Pull requests タブに表示されている PR #1 をクリックして開きます。',
    'ステップ2: `Files changed` サブタブで変更内容に不審な点がないか確認します。',
    'ステップ3: 問題ないことが確認できたら、緑色の「Merge pull request」ボタンを押せばクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'docs-portal',
      initialMessage: 'chore: ドキュメントポータル初期版',
      files: {
        'README.md': '# Docs Portal\n\n開発ガイドポータルです。\n',
        'theme.css': 'body {\n  font-size: 14px;\n}\n',
      },
    });
    repo = commitDirectlyToRemote(repo, {
      branch: 'docs/add-quickstart',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'docs: クイックスタート手順をREADMEへ追記',
      patchFiles: {
        'README.md':
          '# Docs Portal\n\n開発ガイドポータルです。\n\n## クイックスタート\n1. `npm install`\n2. `npm run dev`\n',
      },
    }).state;
    const pr = createPullRequest(repo, {
      title: 'docs: クイックスタート手順をREADMEへ追記',
      description: '新規メンバー向けにセットアップ手順を追記しました。ご確認お願いします！',
      baseBranch: 'main',
      headBranch: 'docs/add-quickstart',
      author: 'dev-hanako',
    });
    if (pr.ok) repo = pr.state;
    return repo;
  },
  getQuickChips: () => [
    { label: 'git fetch', command: 'git fetch', executeImmediately: true },
    { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
  ],
  evaluate: (state) => {
    const pr = state.remote.pullRequests[0];
    const merged = pr?.status === 'merged';
    const items: StageCheckItem[] = [
      { id: 'merge-pr1', label: 'PR #1 の差分を確認し Merge pull request でマージする', done: merged },
    ];
    return { items, isCleared: merged };
  },
};

const STAGE_4_2: StageDefinition = {
  id: '4-2',
  code: '4-2',
  worldId: 4,
  stepInWorld: 2,
  number: 11,
  difficulty: 2,
  title: '秘密鍵流出を阻止せよ（セキュリティ検閲）',
  subtitle: '安全なCSS修正はマージし、秘密鍵直書きPRを見抜いて差し戻そう',
  role: 'maintainer',
  xpReward: 230,
  repoName: 'shop-frontend',
  defaultTab: 'pulls',
  commandsLearned: ['Files changed', 'Request changes', '再レビュー＆マージ'],
  story:
    '2件のPRが届いています！両方の `Files changed` を必ずチェックしましょう。安全なCSS修正PR（#1）はそのままマージし、本番用の秘密鍵が直書きされている危険なPR（#2）は `Request changes` で差し戻し、開発者Botの修正再Pushを確認してから安全にマージしてください！',
  clearSummary:
    '管理者として Unified Diff から秘密鍵の直書きを見抜き、セキュリティ事故を未然に防ぐコードレビューを実践できました！',
  hints: [
    'ステップ1: PR #1（ボタンCSS修正）を開き、`Files changed` で安全を確認したら「Merge pull request」でマージします。',
    'ステップ2: PR #2（決済API設定）の `Files changed` を開くと `STRIPE_SECRET_KEY = "sk_live_..."` が直書きされています。「Request changes」で修正を依頼しましょう。',
    'ステップ3: `dev-taro` Bot が環境変数参照へ直したコミットを再Pushします。差分を再確認して「Merge pull request」を押せばクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'shop-frontend',
      initialMessage: 'chore: ショップフロントエンド初期構築',
      files: {
        'styles.css':
          '.buy-button {\n  background-color: #238636;\n  color: #ffffff;\n  padding: 8px 14px;\n  border-radius: 6px;\n}\n',
        'config.ts': 'export const SHOP_NAME = "GitRole Store";\nexport const CURRENCY = "JPY";\n',
        'README.md': '# Shop Frontend\n\n管理者ロールとして 2 件の PR をレビューしてください。\n',
      },
    });
    repo = commitDirectlyToRemote(repo, {
      branch: 'fix/button-style',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'fix: 購入ボタンのホバー視認性と余白を改善',
      patchFiles: {
        'styles.css':
          '.buy-button {\n  background-color: #238636;\n  color: #ffffff;\n  padding: 10px 18px;\n  border-radius: 6px;\n  font-weight: 600;\n}\n\n.buy-button:hover {\n  background-color: #2ea043;\n}\n',
      },
    }).state;
    const pr1 = createPullRequest(repo, {
      title: 'fix: 購入ボタンのホバー視認性と余白を改善',
      description: '購入ボタンの視認性とホバー演出を改善しました。CSS のみの変更です。',
      baseBranch: 'main',
      headBranch: 'fix/button-style',
      author: 'dev-hanako',
    });
    if (pr1.ok) repo = pr1.state;

    repo = commitDirectlyToRemote(repo, {
      branch: 'feat/payment-api',
      fromBranch: 'main',
      author: 'dev-taro',
      message: 'feat: 決済APIクライアントの設定を追加',
      patchFiles: {
        'config.ts':
          'export const SHOP_NAME = "GitRole Store";\nexport const CURRENCY = "JPY";\n\n// 決済API接続設定\nexport const PAYMENT_API_URL = "https://api.example-shop.jp/v1/payments";\nexport const STRIPE_SECRET_KEY = "sk_live_98a7f6d5e4c3b2a1_DO_NOT_COMMIT";\n',
      },
    }).state;
    const pr2 = createPullRequest(repo, {
      title: 'feat: 決済APIクライアントの設定を追加',
      description: '決済APIの接続設定を config.ts に追加しました。問題なければマージお願いします！',
      baseBranch: 'main',
      headBranch: 'feat/payment-api',
      author: 'dev-taro',
    });
    if (pr2.ok) repo = pr2.state;
    return repo;
  },
  getQuickChips: () => [
    { label: 'git fetch', command: 'git fetch', executeImmediately: true },
    { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
  ],
  beforeMergeGuard: (state, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr || pr.headBranch !== 'feat/payment-api') return { allowed: true };
    const headHash = state.remote.branches[pr.headBranch];
    const configContent = headHash ? state.remote.commits[headHash]?.tree['config.ts'] ?? '' : '';
    if (configContent.includes('sk_live_')) {
      return {
        allowed: false,
        reason:
          '⚠️ セキュリティブロック！このPRの config.ts に本番用の秘密鍵（sk_live_...）が直書きされたままです。Files changed を確認し、「Request changes」で修正を依頼してください。',
      };
    }
    return { allowed: true };
  },
  onPrReviewed: (state, runtime, prNumber, reviewState) => {
    if (reviewState !== 'changes_requested') return null;
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return null;

    if (pr.headBranch === 'fix/button-style') {
      const reply = addPullRequestReview(state, prNumber, {
        author: 'dev-hanako',
        authorRole: '開発者Bot',
        body: 'ご確認ありがとうございます！こちらは安全な CSS のみの修正ですので、そのまま `Merge pull request` でマージしてください！',
      });
      if (!reply.ok) return null;
      return {
        state: reply.state,
        runtime,
        notifications: [{ title: 'dev-hanako からの返信', body: 'PR #1 は安全なCSS修正です。マージしましょう。', tone: 'info' }],
        focusPrNumber: prNumber,
      };
    }

    if (pr.headBranch === 'feat/payment-api' && !runtime.stage42BotFixedSecret) {
      const fixed = commitDirectlyToRemote(state, {
        branch: 'feat/payment-api',
        author: 'dev-taro',
        authorRole: '開発者Bot',
        message: 'fix: 秘密鍵の直書きを削除し環境変数参照に変更',
        patchFiles: {
          'config.ts':
            'export const SHOP_NAME = "GitRole Store";\nexport const CURRENCY = "JPY";\n\n// 決済API接続設定（秘密鍵は環境変数から安全に読み込む）\nexport const PAYMENT_API_URL = "https://api.example-shop.jp/v1/payments";\nexport const PAYMENT_API_KEY = import.meta.env.VITE_PAYMENT_API_KEY ?? "";\n',
        },
        prFollowUpComment:
          '鋭いご指摘ありがとうございます！直書きを削除し、環境変数 `VITE_PAYMENT_API_KEY` を参照する修正コミットを再Pushしました！`Files changed` を再確認のうえマージをお願いします。',
      });
      return {
        state: fixed.state,
        runtime: { ...runtime, stage42BotFixedSecret: true },
        notifications: [
          {
            title: 'dev-taro が修正コミットを再Pushしました！',
            body: 'PR #2 の秘密鍵が環境変数へ修正されました。再確認してマージしましょう。',
            tone: 'success',
          },
        ],
        terminalLines: [
          { text: '🤖 [dev-taro] PR #2 へ修正コミットをPushしました: 秘密鍵削除 → 環境変数参照', tone: 'success' },
        ],
        focusPrNumber: prNumber,
      };
    }
    return null;
  },
  evaluate: (state) => {
    const cssPr = state.remote.pullRequests.find((p) => p.headBranch === 'fix/button-style');
    const secPr = state.remote.pullRequests.find((p) => p.headBranch === 'feat/payment-api');
    const remoteMainHash = state.remote.branches['main'];
    const mainConfig = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree['config.ts'] ?? '' : '';
    const isSafeConfig = !mainConfig.includes('sk_live_') && mainConfig.includes('VITE_PAYMENT_API_KEY');

    const items: StageCheckItem[] = [
      { id: 'merge-css', label: 'PR #1（安全なCSS修正）を確認してマージする', done: cssPr?.status === 'merged' },
      { id: 'reject-secret', label: 'PR #2（秘密鍵直書き）を見抜き Request changes する', done: Boolean(secPr?.everRequestedChanges) },
      { id: 'merge-fixed', label: '修正コミットを再確認し、PR #2 を安全にマージする', done: Boolean(secPr?.everRequestedChanges && secPr?.status === 'merged' && isSafeConfig) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_4_3: StageDefinition = {
  id: '4-3',
  code: '4-3',
  worldId: 4,
  stepInWorld: 3,
  number: 12,
  difficulty: 3,
  isBoss: true,
  title: '3件のPRトリアージ（バグ修正＆危険PRクローズ）',
  subtitle: '安全PRのマージ・バグPRの差し戻し・破壊的PRのクローズを的確に捌き切れ！',
  role: 'maintainer',
  xpReward: 270,
  repoName: 'commerce-engine',
  defaultTab: 'pulls',
  commandsLearned: ['Files changed精査', 'Request changes', 'Close pull request'],
  story:
    'World 4 ボス戦！同時に3件のPRが届きました。それぞれ見極めて適切に処置してください：\n① 安全なPRはそのままマージ\n② ロジックバグ（割引の計算ミス！）があるPRは `Request changes` → Bot修正後にマージ\n③ 重要な `core.ts` を誤削除している不要PRは `Close pull request` で却下！',
  clearSummary:
    '安全承認・バグ差し戻し・破壊的PRのクローズという管理者の3大トリアージ判断を完遂し、World 4 を完全制覇しました！',
  hints: [
    'ステップ1: PR #1（ヘッダー調整）の `Files changed` を確認し、安全なのでそのまま「Merge pull request」。',
    'ステップ2: PR #2（割引計算）の `Files changed` を見ると `price + discount` と加算バグがあります。「Request changes」すると `dev-mika` が即座に `price - discount` へ修正Pushするので、確認してマージしましょう。',
    'ステップ3: PR #3（一時ファイル整理）は本番用の `core.ts` を誤って丸ごと削除しています！「Close pull request」で安全にクローズすればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'commerce-engine',
      initialMessage: 'chore: コマースエンジン初期構成',
      files: {
        'header.css': '.site-header {\n  height: 56px;\n  background: #010409;\n}\n',
        'pricing.ts':
          'export function applyDiscount(price: number, discount: number): number {\n  return price;\n}\n',
        'core.ts':
          '// 本番決済・在庫管理の重要コアモジュール（絶対に削除しないこと！）\nexport function bootCommerceEngine(): string {\n  return "ENGINE_READY";\n}\n',
      },
    });

    // PR #1: 安全なCSS調整
    repo = commitDirectlyToRemote(repo, {
      branch: 'feat/dark-header',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'style: ヘッダーに下線ボーダーを追加',
      patchFiles: {
        'header.css':
          '.site-header {\n  height: 56px;\n  background: #010409;\n  border-bottom: 1px solid #30363d;\n}\n',
      },
    }).state;
    const pr1 = createPullRequest(repo, {
      title: 'style: ヘッダーに下線ボーダーを追加',
      description: 'ダークテーマ時の境界視認性を上げるため1pxボーダーを追加しました。',
      baseBranch: 'main',
      headBranch: 'feat/dark-header',
      author: 'dev-hanako',
    });
    if (pr1.ok) repo = pr1.state;

    // PR #2: ロジックバグ（割引を加算してしまっている！）
    repo = commitDirectlyToRemote(repo, {
      branch: 'fix/discount-calc',
      fromBranch: 'main',
      author: 'dev-mika',
      message: 'feat: クーポン割引計算を実装',
      patchFiles: {
        'pricing.ts':
          'export function applyDiscount(price: number, discount: number): number {\n  // クーポン割引を適用\n  return price + discount;\n}\n',
      },
    }).state;
    const pr2 = createPullRequest(repo, {
      title: 'feat: クーポン割引計算を実装',
      description: 'applyDiscount で割引額を反映するように実装しました。レビューお願いします！',
      baseBranch: 'main',
      headBranch: 'fix/discount-calc',
      author: 'dev-mika',
    });
    if (pr2.ok) repo = pr2.state;

    // PR #3: 重要な core.ts を誤削除している破壊的PR
    repo = commitDirectlyToRemote(repo, {
      branch: 'chore/cleanup-old-files',
      fromBranch: 'main',
      author: 'dev-sato',
      message: 'chore: 不要そうなファイルを整理',
      patchFiles: {},
      deleteFiles: ['core.ts'],
    }).state;
    const pr3 = createPullRequest(repo, {
      title: 'chore: 古い不要ファイルを整理',
      description: '使われていなさそうなファイルを削除しました。確認お願いします。',
      baseBranch: 'main',
      headBranch: 'chore/cleanup-old-files',
      author: 'dev-sato',
    });
    if (pr3.ok) repo = pr3.state;

    return repo;
  },
  getQuickChips: () => [
    { label: 'git fetch', command: 'git fetch', executeImmediately: true },
    { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
  ],
  beforeMergeGuard: (state, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return { allowed: true };
    const headHash = state.remote.branches[pr.headBranch];
    const headTree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};

    if (pr.headBranch === 'fix/discount-calc' && (headTree['pricing.ts'] ?? '').includes('price + discount')) {
      return {
        allowed: false,
        reason:
          '⚠️ ロジックバグを検出！pricing.ts で割引額が引き算ではなく足し算（price + discount）になっています！Files changed を確認し、「Request changes」で修正を依頼してください。',
      };
    }
    if (pr.headBranch === 'chore/cleanup-old-files' && headTree['core.ts'] === undefined) {
      return {
        allowed: false,
        reason:
          '⚠️ 重大事故ブロック！本番必須モジュール core.ts が丸ごと削除されています！この不要PRはマージせず「Close pull request」でクローズしてください。',
      };
    }
    return { allowed: true };
  },
  onPrReviewed: (state, runtime, prNumber, reviewState) => {
    if (reviewState !== 'changes_requested') return null;
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return null;

    if (pr.headBranch === 'fix/discount-calc' && !runtime.stage43BotFixedCalc) {
      const fixed = commitDirectlyToRemote(state, {
        branch: 'fix/discount-calc',
        author: 'dev-mika',
        authorRole: '開発者Bot',
        message: 'fix: 割引計算を price - discount（下限0）に修正',
        patchFiles: {
          'pricing.ts':
            'export function applyDiscount(price: number, discount: number): number {\n  // クーポン割引を正しく減算（0円未満にならないよう保護）\n  return Math.max(0, price - discount);\n}\n',
        },
        prFollowUpComment:
          '危ないところでした…ご指摘ありがとうございます！`Math.max(0, price - discount)` へ修正コミットを再Pushしました。再確認してマージをお願いします！',
      });
      return {
        state: fixed.state,
        runtime: { ...runtime, stage43BotFixedCalc: true },
        notifications: [
          {
            title: 'dev-mika が計算バグを修正Pushしました！',
            body: 'PR #2 の pricing.ts が正しく修正されました。確認してマージしましょう。',
            tone: 'success',
          },
        ],
        terminalLines: [
          { text: '🤖 [dev-mika] PR #2 へ修正コミットをPushしました: Math.max(0, price - discount)', tone: 'success' },
        ],
        focusPrNumber: prNumber,
      };
    }

    if (pr.headBranch === 'chore/cleanup-old-files') {
      const reply = addPullRequestReview(state, prNumber, {
        author: 'dev-sato',
        authorRole: '開発者Bot',
        body: '申し訳ありません！誤って古い実験ブランチから重要な `core.ts` を消したPRを出してしまいました。このPRは不要なので **`Close pull request`** ボタンでクローズしてください！',
      });
      if (!reply.ok) return null;
      return {
        state: reply.state,
        runtime,
        notifications: [
          {
            title: 'dev-sato からの返信',
            body: 'PR #3 は不要な誤爆PRでした。「Close pull request」でクローズしましょう。',
            tone: 'warning',
          },
        ],
        focusPrNumber: prNumber,
      };
    }

    return null;
  },
  evaluate: (state) => {
    const pr1 = state.remote.pullRequests.find((p) => p.headBranch === 'feat/dark-header');
    const pr2 = state.remote.pullRequests.find((p) => p.headBranch === 'fix/discount-calc');
    const pr3 = state.remote.pullRequests.find((p) => p.headBranch === 'chore/cleanup-old-files');
    const remoteMainHash = state.remote.branches['main'];
    const mainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const calcFixed = (mainTree['pricing.ts'] ?? '').includes('price - discount');
    const coreSafe = mainTree['core.ts'] !== undefined;

    const items: StageCheckItem[] = [
      { id: 'pr1', label: 'PR #1（安全なヘッダー調整）をマージする', done: pr1?.status === 'merged' },
      { id: 'pr2', label: 'PR #2（割引計算バグ）を差し戻し→修正確認後にマージする', done: Boolean(pr2?.everRequestedChanges && pr2?.status === 'merged' && calcFixed) },
      { id: 'pr3', label: 'PR #3（core.ts 誤削除）を Close pull request で却下する', done: Boolean(pr3?.status === 'closed' && coreSafe) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/* ============================================================================
 * World 5: 共同開発ロール — 同期・コンフリクト解消・リリース出荷（共同開発ロール）
 * ============================================================================ */

const STAGE_5_1: StageDefinition = {
  id: '5-1',
  code: '5-1',
  worldId: 5,
  stepInWorld: 1,
  number: 13,
  difficulty: 1,
  title: 'Push拒否（fetch first）と git pull 同期',
  subtitle: 'リモートが先行した状態で git pull によるクリーンな同期を体験しよう',
  role: 'collaborator',
  xpReward: 220,
  repoName: 'team-sync',
  defaultTab: 'code',
  commandsLearned: ['git push (rejected)', 'git pull origin main', 'git push'],
  story:
    'World 5 は共同開発の実戦！あなたが気づかないうちに、チームメンバー `teammate-ken` がすでに `origin/main` へ `CHANGELOG.md` を追加してPushしています。まず `README.md` を編集・コミットして `git push` を試してみましょう（`fetch first` で拒否されます！）。その後 `git pull origin main` で最新を取り込んでから再度 `git push` を成功させましょう！',
  clearSummary:
    'チーム開発で頻出する Non-Fast-Forward の Push 拒否を理解し、`git pull` で最新を取り込んで安全に同期する手順を体得しました！',
  hints: [
    'ステップ1: Code タブで `README.md` を編集・保存 → `git add .` → `git commit -m "docs: READMEを追記"`。',
    'ステップ2: `git push` を試すとリモートが先行しているため拒否されます。続けて `git pull origin main` を実行しましょう（別ファイルなので競合なしで自動マージされます！）。',
    'ステップ3: もう一度 `git push origin main` を実行すればリモートへ同期完了してクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'team-sync',
      initialMessage: 'chore: チーム共同リポジトリを初期化',
      files: {
        'README.md': '# Team Sync\n\nここに自分の担当メモを追記してコミットしましょう。\n',
      },
    });
    // リモート origin/main だけが先行して別ファイル CHANGELOG.md を追加済み
    repo = commitDirectlyToRemote(repo, {
      branch: 'main',
      author: 'teammate-ken',
      message: 'docs: CHANGELOG.md を先に追加',
      patchFiles: {
        'CHANGELOG.md': '# Changelog\n\n- v1.1.0: チーム同期デモ追加 (by teammate-ken)\n',
      },
    }).state;
    return repo;
  },
  getQuickChips: (state) => {
    const hasChangelogLocal = state.workingDir['CHANGELOG.md'] !== undefined;
    if (!hasChangelogLocal) {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "docs: READMEを追記"', command: 'git commit -m "docs: READMEを追記"', executeImmediately: false },
        { label: 'git push', command: 'git push', executeImmediately: true },
        { label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true },
      ];
    }
    return [
      { label: 'git push origin main', command: 'git push origin main', executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const rootReadme = rootHash ? state.commits[rootHash]?.tree['README.md'] ?? '' : '';
    const localMain = state.branches['main'];
    const remoteMain = state.remote.branches['main'];
    const localTree = localMain ? state.commits[localMain]?.tree ?? {} : {};
    const remoteTree = remoteMain ? state.remote.commits[remoteMain]?.tree ?? {} : {};

    const editedReadmeCommitted = localTree['README.md'] !== rootReadme;
    const pulledRemote = localTree['CHANGELOG.md'] !== undefined;
    const syncedPush =
      Boolean(localMain && remoteMain && localMain === remoteMain) &&
      remoteTree['README.md'] !== rootReadme &&
      remoteTree['CHANGELOG.md'] !== undefined;

    const items: StageCheckItem[] = [
      { id: 'commit', label: 'README.md を編集してローカルでコミットする', done: editedReadmeCommitted },
      { id: 'pull', label: 'git pull origin main で teammate-ken の更新を取り込む', done: pulledRemote && editedReadmeCommitted },
      { id: 'push', label: 'マージ結果を git push origin main でリモートへ反映する', done: syncedPush },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_5_2: StageDefinition = {
  id: '5-2',
  code: '5-2',
  worldId: 5,
  stepInWorld: 2,
  number: 14,
  difficulty: 2,
  title: 'マージコンフリクト解消とPRマージ',
  subtitle: '同一行の衝突をエディタで解消し、マージコミット→Push→PRマージまで完遂しよう',
  role: 'collaborator',
  xpReward: 280,
  repoName: 'release-portal',
  defaultTab: 'code',
  commandsLearned: ['git pull origin main', 'コンフリクト解消', 'PRマージ'],
  story:
    'いよいよ本格的なコンフリクト解消！新ブランチを作成して `release.ts` の `RELEASE_NOTE` を編集・コミットしましょう。直後に別メンバーBot（`teammate-ken`）が同じ行を先に `origin/main` へ更新します！`git pull origin main` でコンフリクトを発生させ、エディタでマーカーを解消してコミット＆Push → PR作成＆マージまでやり遂げてください。',
  clearSummary:
    '実務で最も緊張するマージコンフリクトを落ち着いて検出し、マーカー解消→マージコミット→PRマージまで完遂しました！',
  hints: [
    'ステップ1: `git switch -c feature/release-note` → `release.ts` の `RELEASE_NOTE` を書き換えて保存 → `git add .` → `git commit -m "docs: リリースノート更新"`。',
    'ステップ2: `teammate-ken` の更新通知が出たら `git pull origin main` を実行。`release.ts` にコンフリクトが発生します！',
    'ステップ3: Code タブで `<<<<<<< HEAD` / `=======` / `>>>>>>> origin/main` を削除して文言を統合・保存 → `git add release.ts` → `git commit -m "merge: 競合解消"` → `git push -u origin feature/release-note` → Pull requests タブでPR作成＆マージ！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'release-portal',
      initialMessage: 'chore: リリースポータル初期版',
      files: {
        'release.ts':
          'export const APP_TITLE = "GitRole Portal";\nexport const VERSION = "1.9.0";\nexport const RELEASE_NOTE = "初期リリースノート";\nexport const TEAM = "core-engineering";\n',
        'README.md':
          '# Release Portal\n\n新ブランチで release.ts を更新し、origin/main とのコンフリクトを解消して PR をマージしましょう。\n',
      },
    }),
  getQuickChips: (state, runtime) => {
    const current = getCurrentBranch(state) ?? 'main';
    if (state.mergeState && state.mergeState.conflictedFiles.length > 0) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git add release.ts', command: 'git add release.ts', executeImmediately: true },
        { label: 'git commit -m "merge: コンフリクトを解消"', command: 'git commit -m "merge: コンフリクトを解消"', executeImmediately: false },
      ];
    }
    if (state.mergeState && state.mergeState.conflictedFiles.length === 0) {
      return [
        { label: 'git commit -m "merge: コンフリクトを解消"', command: 'git commit -m "merge: コンフリクトを解消"', executeImmediately: true },
      ];
    }
    if (current === 'main') {
      return [
        { label: 'git switch -c feature/release-note', command: 'git switch -c feature/release-note', executeImmediately: true },
      ];
    }
    if (runtime.teammateBotPushed && state.conflictsEncountered === 0) {
      return [
        { label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (state.conflictsEncountered > 0) {
      return [
        { label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true },
        { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
      ];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "docs: リリースノートを更新"', command: 'git commit -m "docs: リリースノートを更新"', executeImmediately: false },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (runtime.teammateBotPushed) return null;
    if (result.action !== 'commit' || result.exitCode !== 0) return null;
    const currentBranch = getCurrentBranch(state);
    if (!currentBranch || currentBranch === 'main') return null;

    const remoteMainHash = state.remote.branches['main'];
    const baseRelease =
      (remoteMainHash ? state.remote.commits[remoteMainHash]?.tree['release.ts'] : undefined) ?? '';
    const playerRelease = state.workingDir['release.ts'] ?? baseRelease;
    const baseLines = baseRelease.replace(/\r\n/g, '\n').split('\n');
    const playerLines = playerRelease.replace(/\r\n/g, '\n').split('\n');

    const nextRemoteLines = [...baseLines];
    let updatedTarget = false;
    const noteIdx = nextRemoteLines.findIndex((l) => l.includes('RELEASE_NOTE'));
    if (noteIdx !== -1 && playerLines[noteIdx] !== baseLines[noteIdx]) {
      nextRemoteLines[noteIdx] =
        'export const RELEASE_NOTE = "v1.9.1 緊急セキュリティ修正（teammate-ken）";';
      updatedTarget = true;
    } else {
      for (let i = 0; i < baseLines.length; i++) {
        if (playerLines[i] !== baseLines[i] && baseLines[i].trim() !== '') {
          nextRemoteLines[i] = `${baseLines[i]} // teammate-ken が先に更新`;
          updatedTarget = true;
          break;
        }
      }
    }
    if (!updatedTarget && noteIdx !== -1) {
      nextRemoteLines[noteIdx] =
        'export const RELEASE_NOTE = "v1.9.1 緊急セキュリティ修正（teammate-ken）";';
    }

    const updated = commitDirectlyToRemote(state, {
      branch: 'main',
      author: 'teammate-ken',
      authorRole: 'チームメンバーBot',
      message: 'fix: リリースノートへ緊急セキュリティ修正を追記',
      patchFiles: { 'release.ts': nextRemoteLines.join('\n') },
    });

    return {
      state: updated.state,
      runtime: { ...runtime, teammateBotPushed: true },
      notifications: [
        {
          title: '別メンバーが origin/main を先に更新しました！',
          body: 'teammate-ken が release.ts を更新しました。`git pull origin main` で最新を取り込みましょう。',
          tone: 'warning',
        },
      ],
      terminalLines: [
        { text: '📢 [チーム通知] teammate-ken が origin/main の release.ts を更新しました！', tone: 'warning' },
        { text: '💡 `git pull origin main` を実行してください（コンフリクトが発生します）。', tone: 'info' },
      ],
    };
  },
  evaluate: (state, runtime) => {
    const rootHash = findRootCommitHash(state);
    const featureBranches = Object.keys(state.branches).filter((b) => b !== 'main');
    const hasFeatureCommit = featureBranches.some(
      (b) => rootHash && state.branches[b] && state.branches[b] !== rootHash,
    );
    const hasResolvedMergeCommit =
      state.conflictsEncountered > 0 &&
      state.mergeState === null &&
      Object.values(state.commits).some(
        (c) => c.parents.length >= 2 && treeHasNoConflictMarkers(c.tree),
      );
    const pushedFeaturePr = state.remote.pullRequests.find((pr) => pr.headBranch !== 'main');
    const mergedPr = state.remote.pullRequests.find(
      (pr) => pr.headBranch !== 'main' && pr.status === 'merged',
    );
    const remoteMainHash = state.remote.branches['main'];
    const remoteMainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};

    const items: StageCheckItem[] = [
      { id: 'feature-commit', label: '作業ブランチで release.ts を編集してコミットする', done: hasFeatureCommit && Boolean(runtime.teammateBotPushed) },
      { id: 'resolve', label: 'git pull origin main で衝突を解消しマージコミットを作成する', done: hasResolvedMergeCommit },
      { id: 'pr', label: '解消後に git push して PR を作成する', done: Boolean(hasResolvedMergeCommit && pushedFeaturePr) },
      { id: 'merge', label: 'PR を main へマージして完了する（マーカー残なし）', done: Boolean(hasResolvedMergeCommit && mergedPr && treeHasNoConflictMarkers(remoteMainTree)) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_5_3: StageDefinition = {
  id: '5-3',
  code: '5-3',
  worldId: 5,
  stepInWorld: 3,
  number: 15,
  difficulty: 3,
  isBoss: true,
  title: '最終試練：本番リリースと git tag 出荷',
  subtitle: 'コンフリクト解消→PRマージ→main同期→リリースタグ v2.0.0 を作成＆Pushせよ！',
  role: 'collaborator',
  xpReward: 340,
  repoName: 'gitrole-prod',
  defaultTab: 'code',
  commandsLearned: ['git pull origin main', 'PRマージ', 'git tag v2.0.0', 'git push origin v2.0.0'],
  story:
    '全15ステージの最終試練！① 新ブランチで `version.ts` の `VERSION` を `"2.0.0"` に変更・コミット（直後に別メンバーが `origin/main` を更新！）→ ② `git pull origin main` でコンフリクトを解消・コミット＆Push → PR作成＆マージ → ③ `git switch main` → `git pull origin main` で最新本番を取得し、リリースタグ `git tag v2.0.0` を打って `git push origin v2.0.0`（または `--tags`）で出荷完了させましょう！',
  clearSummary:
    'ブランチ開発・コンフリクト解消・PRマージ・最新同期・リリースタグ出荷まで、ソフトウェア開発の完全サイクルを制覇しました！あなたは真の GitRole グランドマスターです！',
  hints: [
    'ステップ1: `git switch -c feature/v2-release` → Code タブで `version.ts` の `"1.9.0"` を `"2.0.0"` に変えて保存 → `git add .` → `git commit -m "chore: v2.0.0へバージョンアップ"`。',
    'ステップ2: 通知が出たら `git pull origin main` → `version.ts` のコンフリクトマーカーを消して `"2.0.0"` が残るように保存 → `git add version.ts` → `git commit -m "merge: 競合解消"` → `git push -u origin feature/v2-release` → Pull requests タブでPR作成＆マージ。',
    'ステップ3: `git switch main` → `git pull origin main` → `git tag v2.0.0` → `git push origin v2.0.0` を実行すると Commits グラフに `v2.0.0 (公開済)` タグが刻まれて完全制覇です！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'gitrole-prod',
      initialMessage: 'chore: v1.9.0 本番環境ベース',
      files: {
        'version.ts':
          'export const APP = "GitRole Quest";\nexport const VERSION = "1.9.0";\nexport const CHANNEL = "stable";\n',
        'README.md':
          '# GitRole Production\n\n最終ミッション: v2.0.0 リリースをマージし、git tag v2.0.0 をリモートへ公開しましょう！\n',
      },
    }),
  getQuickChips: (state, runtime) => {
    const current = getCurrentBranch(state) ?? 'main';
    const prMerged = state.remote.pullRequests.some((p) => p.status === 'merged');
    if (state.mergeState && state.mergeState.conflictedFiles.length > 0) {
      return [
        { label: 'git add version.ts', command: 'git add version.ts', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (state.mergeState && state.mergeState.conflictedFiles.length === 0) {
      return [
        { label: 'git commit -m "merge: リリース競合を解消"', command: 'git commit -m "merge: リリース競合を解消"', executeImmediately: true },
      ];
    }
    if (prMerged) {
      if (current !== 'main') {
        return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
      }
      if (state.branches['main'] !== state.remote.branches['main']) {
        return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
      }
      if (!state.tags['v2.0.0']) {
        return [{ label: 'git tag v2.0.0', command: 'git tag v2.0.0', executeImmediately: true }];
      }
      return [
        { label: 'git push origin v2.0.0', command: 'git push origin v2.0.0', executeImmediately: true },
        { label: 'git push --tags', command: 'git push --tags', executeImmediately: true },
      ];
    }
    if (current === 'main') {
      return [
        { label: 'git switch -c feature/v2-release', command: 'git switch -c feature/v2-release', executeImmediately: true },
      ];
    }
    if (runtime.teammateBotPushed && state.conflictsEncountered === 0) {
      return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
    }
    if (state.conflictsEncountered > 0) {
      return [{ label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true }];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "chore: v2.0.0へ更新"', command: 'git commit -m "chore: v2.0.0へ更新"', executeImmediately: false },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (runtime.teammateBotPushed) return null;
    if (result.action !== 'commit' || result.exitCode !== 0) return null;
    const currentBranch = getCurrentBranch(state);
    if (!currentBranch || currentBranch === 'main') return null;

    const remoteMainHash = state.remote.branches['main'];
    const baseVer = (remoteMainHash ? state.remote.commits[remoteMainHash]?.tree['version.ts'] : undefined) ?? '';
    const playerVer = state.workingDir['version.ts'] ?? baseVer;
    const baseLines = baseVer.replace(/\r\n/g, '\n').split('\n');
    const playerLines = playerVer.replace(/\r\n/g, '\n').split('\n');
    const nextRemoteLines = [...baseLines];
    const verIdx = nextRemoteLines.findIndex((l) => l.includes('VERSION'));
    if (verIdx !== -1 && playerLines[verIdx] !== baseLines[verIdx]) {
      nextRemoteLines[verIdx] = 'export const VERSION = "1.9.1-hotfix";';
    } else if (verIdx !== -1) {
      nextRemoteLines[verIdx] = 'export const VERSION = "1.9.1-hotfix";';
    }

    const updated = commitDirectlyToRemote(state, {
      branch: 'main',
      author: 'teammate-ken',
      authorRole: 'チームメンバーBot',
      message: 'fix: v1.9.1 緊急パッチを先行リリース',
      patchFiles: { 'version.ts': nextRemoteLines.join('\n') },
    });

    return {
      state: updated.state,
      runtime: { ...runtime, teammateBotPushed: true },
      notifications: [
        {
          title: '緊急パッチが origin/main へ入りました！',
          body: 'teammate-ken が version.ts を 1.9.1-hotfix に更新しました。`git pull origin main` で競合を解消しましょう！',
          tone: 'warning',
        },
      ],
      terminalLines: [
        { text: '📢 [チーム通知] teammate-ken が origin/main の version.ts を更新しました！`git pull origin main` で同期しましょう。', tone: 'warning' },
      ],
    };
  },
  evaluate: (state, runtime) => {
    const hasResolvedConflict =
      state.conflictsEncountered > 0 &&
      state.mergeState === null &&
      Object.values(state.commits).some(
        (c) => c.parents.length >= 2 && treeHasNoConflictMarkers(c.tree),
      );
    const mergedPr = state.remote.pullRequests.find(
      (pr) => pr.headBranch !== 'main' && pr.status === 'merged',
    );
    const remoteMainHash = state.remote.branches['main'];
    const remoteMainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const mainIsV2Clean =
      (remoteMainTree['version.ts'] ?? '').includes('2.0.0') &&
      treeHasNoConflictMarkers(remoteMainTree);
    const hasLocalTag = Boolean(state.tags['v2.0.0']);
    const pushedTag = Boolean(
      state.remote.tags['v2.0.0'] &&
        remoteMainHash &&
        state.remote.tags['v2.0.0'] === remoteMainHash,
    );

    const items: StageCheckItem[] = [
      { id: 'resolve', label: 'v2.0.0 作業ブランチでコンフリクトを解消してコミットする', done: Boolean(runtime.teammateBotPushed) && hasResolvedConflict },
      { id: 'merge', label: 'Push → PR作成＆マージで origin/main を v2.0.0 にする', done: Boolean(hasResolvedConflict && mergedPr && mainIsV2Clean) },
      { id: 'tag', label: 'main を最新化（git pull）し git tag v2.0.0 を作成する', done: Boolean(mergedPr && hasLocalTag && state.tags['v2.0.0'] === remoteMainHash) },
      { id: 'push-tag', label: 'git push origin v2.0.0（または --tags）でタグを公開する', done: Boolean(hasResolvedConflict && mergedPr && mainIsV2Clean && pushedTag) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/* ============================================================================
 * ワールド・ステージ一覧エクスポート
 * ============================================================================ */

export const WORLDS: ReadonlyArray<WorldDefinition> = [
  {
    id: 1,
    title: 'World 1: Gitの基礎と履歴管理',
    subtitle: '編集・差分確認・取消・コミット整理の基礎を固める',
    role: 'solo',
    stageIds: ['1-1', '1-2', '1-3'],
  },
  {
    id: 2,
    title: 'World 2: ブランチ戦略と統合',
    subtitle: 'Fast-Forward・3-wayマージ・ホットフィックスと後片付け',
    role: 'solo',
    stageIds: ['2-1', '2-2', '2-3'],
  },
  {
    id: 3,
    title: 'World 3: 開発者ロール（PR送信・修正往復）',
    subtitle: 'リモートPush・PR作成・差し戻し対応・git stash 割り込み退避',
    role: 'developer',
    stageIds: ['3-1', '3-2', '3-3'],
  },
  {
    id: 4,
    title: 'World 4: 管理者ロール（レビュー・リポジトリ保護）',
    subtitle: 'Unified Diff精査・秘密鍵流出阻止・バグ差し戻し・危険PRクローズ',
    role: 'maintainer',
    stageIds: ['4-1', '4-2', '4-3'],
  },
  {
    id: 5,
    title: 'World 5: 共同開発ロール（同期・競合・出荷）',
    subtitle: 'Push拒否同期・マージコンフリクト解消・v2.0.0 リリースタグ出荷',
    role: 'collaborator',
    stageIds: ['5-1', '5-2', '5-3'],
  },
];

export const STAGES: ReadonlyArray<StageDefinition> = [
  STAGE_1_1,
  STAGE_1_2,
  STAGE_1_3,
  STAGE_2_1,
  STAGE_2_2,
  STAGE_2_3,
  STAGE_3_1,
  STAGE_3_2,
  STAGE_3_3,
  STAGE_4_1,
  STAGE_4_2,
  STAGE_4_3,
  STAGE_5_1,
  STAGE_5_2,
  STAGE_5_3,
];

export const STAGE_IDS_IN_ORDER: string[] = STAGES.map((s) => s.id);

export function getStageById(stageId: string): StageDefinition | undefined {
  return STAGES.find((s) => s.id === stageId);
}

export function getWorldById(worldId: number): WorldDefinition | undefined {
  return WORLDS.find((w) => w.id === worldId);
}
