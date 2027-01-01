import type { RepoMainTab } from '../components/RepositoryWorkspace.tsx';
import type { QuickCommandChip } from '../components/TerminalPanel.tsx';
import {
  addPullRequestReview,
  commitDirectlyToRemote,
  createInitialRepo,
  createPullRequest,
  getCurrentBranch,
  getWorkingTreeStatus,
  hasConflictMarkers,
  isAncestor,
  mergePullRequest,
  type CommandExecutionResult,
  type GitRepoState,
  type PullRequestReviewState,
  type TerminalLine,
} from '../git/index.ts';
import type { PlayerRole } from './roles.ts';

/** ステージごとのランタイム補助フラグ（Botイベントの発火済み管理など） */
export interface StageRuntimeFlags {
  /** Stage 3: 管理者Botが差し戻した時点のPR先端コミットハッシュ */
  stage3RejectedAtHash?: string;
  /** Stage 4: 開発者Botが秘密鍵修正コミットをPush済みかどうか */
  stage4BotFixedSecret?: boolean;
  /** Stage 5: 別メンバーBotが origin/main を先行更新済みかどうか */
  stage5BotPushed?: boolean;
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
  number: number;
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
  /** マージ前ガード（Stage 4 の秘密鍵流出防止など） */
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

/** 初期コミット（親が空のルートコミット）のハッシュを取得する */
function findRootCommitHash(state: GitRepoState): string | null {
  const root = Object.values(state.commits).find((c) => c.parents.length === 0);
  return root?.hash ?? null;
}

/** ツリー内の全ファイルにコンフリクトマーカーが残っていないか検証する */
function treeHasNoConflictMarkers(tree: Record<string, string>): boolean {
  return Object.values(tree).every((content) => !hasConflictMarkers(content));
}

/* ============================================================================
 * 全5ステージ定義
 * ============================================================================ */

/** Stage 1（個人）：はじめてのコミット */
const STAGE_1: StageDefinition = {
  id: 'stage-1',
  number: 1,
  title: 'はじめてのコミット',
  subtitle: 'ファイルを編集してステージングし、最初のコミットを記録しよう',
  role: 'solo',
  xpReward: 100,
  repoName: 'hello-git',
  defaultTab: 'code',
  commandsLearned: ['git status', 'git add', 'git commit -m'],
  story:
    'まずは個人開発の基本から！Code タブで README.md（または greeting.js）を編集して保存し、git add と git commit で変更履歴をリポジトリに刻みましょう。',
  clearSummary:
    '編集（Working Tree）→ ステージング（git add）→ コミット（git commit）という Git の基本3ステップを習得しました！',
  hints: [
    'ステップ1: 左側の Code タブで README.md の中身を少し書き換えて、緑色の「保存」ボタンを押しましょう。',
    'ステップ2: ターミナルで `git add .`（または `git add README.md`）を実行し、変更をステージングエリアに載せます。',
    'ステップ3: `git commit -m "docs: READMEを更新"` を実行するとコミットが完了してステージクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'hello-git',
      initialMessage: 'chore: プロジェクトを初期化',
      files: {
        'README.md':
          '# Hello GitRole Quest\n\nGit の基本操作を体験するリポジトリです。\n\n- TODO: ここに自分の意気込みを書いて保存しよう！\n',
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
        { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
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
    const hasEdited = hasNewCommit || st.unstaged.length > 0 || st.staged.length > 0 || st.untracked.length > 0;
    const hasStaged = hasNewCommit || st.staged.length > 0;

    const items: StageCheckItem[] = [
      { id: 'edit', label: 'Code タブでファイルを編集して保存する', done: hasEdited },
      { id: 'add', label: 'git add で変更をステージングする', done: hasStaged },
      {
        id: 'commit',
        label: 'git commit -m "..." でコミットを作成する（未コミット残なし）',
        done: hasNewCommit && st.isClean,
      },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/** Stage 2（個人）：ブランチ作成とマージ */
const STAGE_2: StageDefinition = {
  id: 'stage-2',
  number: 2,
  title: 'ブランチ作成とマージ',
  subtitle: '新ブランチで機能を開発し、安全に main ブランチへ統合しよう',
  role: 'solo',
  xpReward: 150,
  repoName: 'feature-lab',
  defaultTab: 'code',
  commandsLearned: ['git switch -c', 'git switch main', 'git merge'],
  story:
    '実務では main ブランチを直接いじらず、機能用の別ブランチを切って開発します。`git switch -c feature/greeting` でブランチを作成し、app.ts を編集・コミットした後、main へ戻ってマージしましょう！',
  clearSummary:
    '作業ブランチを分けて開発し、main へ安全に統合するブランチ運用フローを習得しました！Commits タブで履歴の繋がりも確認できます。',
  hints: [
    'ステップ1: ターミナルで `git switch -c feature/greeting` を実行して新ブランチを作成・移動します。',
    'ステップ2: Code タブで `app.ts` を編集・保存し、`git add .` → `git commit -m "feat: 挨拶メッセージを追加"` を実行します。',
    'ステップ3: `git switch main` で main に戻り、`git merge feature/greeting` でマージすればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'feature-lab',
      initialMessage: 'chore: 初期アプリをセットアップ',
      files: {
        'app.ts':
          'export const APP_NAME = "Feature Lab";\n\nexport function getGreeting(): string {\n  return "ようこそ！";\n}\n',
        'README.md':
          '# Feature Lab\n\n新ブランチ（例: feature/greeting）を作成して app.ts に機能を追加し、main へマージしましょう。\n',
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
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (current !== 'main') {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "feat: 挨拶機能を更新"', command: 'git commit -m "feat: 挨拶機能を更新"', executeImmediately: false },
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
      ];
    }
    return [
      { label: `git merge ${targetFeature}`, command: `git merge ${targetFeature}`, executeImmediately: true },
      { label: 'git branch', command: 'git branch', executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const current = getCurrentBranch(state);
    const st = getWorkingTreeStatus(state);
    const featureBranches = Object.keys(state.branches).filter((b) => b !== 'main');
    const hasFeatureBranch = featureBranches.length > 0;

    const advancedFeatureBranches = featureBranches.filter((b) => {
      const tip = state.branches[b];
      return Boolean(rootHash && tip && tip !== rootHash);
    });
    const hasFeatureCommit = advancedFeatureBranches.length > 0;

    const mainHash = state.branches['main'];
    const mergedIntoMain = Boolean(
      current === 'main' &&
        st.isClean &&
        mainHash &&
        advancedFeatureBranches.some((b) => isAncestor(state.commits, state.branches[b], mainHash)),
    );

    const items: StageCheckItem[] = [
      { id: 'branch', label: 'main 以外の作業ブランチを作成する（git switch -c）', done: hasFeatureBranch },
      { id: 'commit', label: '作業ブランチで変更をコミットする', done: hasFeatureCommit },
      { id: 'merge', label: 'main に切り替えて作業ブランチをマージする', done: mergedIntoMain },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/** Stage 3（開発者ロール）：PR送信とレビュー修正往復 */
const STAGE_3: StageDefinition = {
  id: 'stage-3',
  number: 3,
  title: 'PR送信とレビュー修正往復',
  subtitle: '開発者ロールでPRを送り、管理者Botからの差し戻しに対応しよう',
  role: 'developer',
  xpReward: 200,
  repoName: 'api-service',
  defaultTab: 'code',
  commandsLearned: ['git push -u origin', 'New pull request', '追加コミット＆再Push'],
  story:
    'あなたは「開発者ロール」です（mainへの直接マージ権限はありません）。新ブランチで api.ts のエンドポイントを `/api/users` に変更して Push ＆ PR を作成しましょう。管理者Botのレビューコメントが届いたら、指示通りに修正して追加コミット＆再Pushします！',
  clearSummary:
    '開発者としてPRを作成し、管理者の差し戻し（Request changes）を受けて同じブランチに追加コミット＆再Pushする実務サイクルを完遂しました！',
  hints: [
    'ステップ1: `git switch -c feature/api-path` → Code タブで `api.ts` の `/users` を `/api/users` 等に編集・保存 → `git add .` → `git commit -m "feat: APIパスを変更"` → `git push -u origin feature/api-path`。',
    'ステップ2: Pull requests タブで「New pull request」を押し、PRを作成すると管理者Botが「v1を追加して」と差し戻します。',
    'ステップ3: Code タブで `api.ts` に `v1`（例: `/api/v1/users`）を含めて保存 → `git add .` → `git commit -m "fix: パスにv1を追加"` → `git push` を実行すると管理者Botが自動マージしてくれます！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'api-service',
      initialMessage: 'chore: APIサービスの初期構成',
      files: {
        'api.ts':
          '// ユーザー一覧エンドポイント設定\nexport const API_ENDPOINT = "/users";\n\nexport function fetchUsersUrl(): string {\n  return API_ENDPOINT;\n}\n',
        'README.md':
          '# API Service\n\n開発者ロールのミッション:\n1. 新ブランチを作成して api.ts を編集・コミット\n2. git push -u origin <ブランチ名> でリモートへ送信\n3. Pull requests タブから PR を作成し、管理者Botのレビューに対応しましょう\n',
      },
    }),
  getQuickChips: (state) => {
    const current = getCurrentBranch(state) ?? 'main';
    const hasOpenPr = state.remote.pullRequests.some((p) => p.status === 'open');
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
        { label: 'git commit -m "fix: エンドポイントにv1を追加"', command: 'git commit -m "fix: エンドポイントにv1を追加"', executeImmediately: false },
        { label: 'git push', command: 'git push', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "feat: APIエンドポイントを更新"', command: 'git commit -m "feat: APIエンドポイントを更新"', executeImmediately: false },
      {
        label: hasOpenPr ? 'git push' : `git push -u origin ${current}`,
        command: hasOpenPr ? 'git push' : `git push -u origin ${current}`,
        executeImmediately: true,
      },
    ];
  },
  onPrCreated: (state, runtime, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr || pr.everRequestedChanges) return null;

    const headHash = state.remote.branches[pr.headBranch];
    const headTree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};
    const apiContent = headTree['api.ts'] ?? '';
    const alreadyHasV1 = /v1/i.test(apiContent);

    const reviewBody = alreadyHasV1
      ? 'PR作成ありがとうございます！すでに `v1` が含まれていますね。チーム規約の確認として、`api.ts` に `export const API_VERSION = "v1";` も追記して追加コミット＆再Pushをお願いします！（レビュー往復の練習です）'
      : 'PR作成ありがとうございます！APIのバージョニング規約に合わせて、エンドポイントに **`v1`** を追加してください（例: `export const API_ENDPOINT = "/api/v1/users";`）。修正したら同じブランチに追加コミット＆再Pushをお願いします！';

    const reviewRes = addPullRequestReview(state, prNumber, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'changes_requested',
      body: reviewBody,
    });
    if (!reviewRes.ok) return null;

    return {
      state: reviewRes.state,
      runtime: { ...runtime, stage3RejectedAtHash: headHash },
      notifications: [
        {
          title: '管理者Bot（reviewer-bot）が差し戻しました',
          body: 'PR #' + prNumber + ' に「v1 を追加して再Pushしてください」とレビューが届きました。',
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
    if (result.action !== 'push' || result.exitCode !== 0 || !result.meta?.branch) {
      return null;
    }
    const pushedBranch = result.meta.branch;
    const pushedHash = state.remote.branches[pushedBranch];
    const pr = state.remote.pullRequests.find(
      (p) => p.status === 'open' && p.headBranch === pushedBranch && p.everRequestedChanges,
    );
    if (!pr || !pushedHash) return null;
    if (runtime.stage3RejectedAtHash && pushedHash === runtime.stage3RejectedAtHash) {
      return null;
    }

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
        terminalLines: [
          {
            text: '🤖 [reviewer-bot] まだ api.ts に "v1" が含まれていません。追記して再コミット＆git push してください。',
            tone: 'warning',
          },
        ],
      };
    }

    // 承認コメント → 管理者権限で自動マージ！
    const approveRes = addPullRequestReview(state, pr.number, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! `v1` の対応を確認しました。管理者権限で `main` ブランチへマージします！',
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
          body: `PR #${pr.number} が main へ統合されました。お疲れさまです！`,
          tone: 'success',
        },
      ],
      terminalLines: [
        {
          text: `🤖 [reviewer-bot] LGTM! PR #${pr.number} を承認し、origin/main へ自動マージしました！`,
          tone: 'success',
        },
      ],
      switchTab: 'pulls',
      focusPrNumber: pr.number,
    };
  },
  evaluate: (state) => {
    const remoteFeatureBranches = Object.keys(state.remote.branches).filter((b) => b !== 'main');
    const hasPushedBranch = remoteFeatureBranches.length > 0;
    const prs = state.remote.pullRequests;
    const hasPr = prs.length > 0;
    const reviewedPr = prs.find((p) => p.everRequestedChanges);
    const mergedPr = prs.find((p) => p.everRequestedChanges && p.status === 'merged');
    const remoteMainHash = state.remote.branches['main'];
    const remoteMainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const mainHasV1 = Object.entries(remoteMainTree)
      .filter(([name]) => name !== 'README.md')
      .some(([, content]) => /v1/i.test(content));

    const items: StageCheckItem[] = [
      { id: 'push', label: '作業ブランチで変更をコミットして git push する', done: hasPushedBranch },
      { id: 'pr', label: 'Pull requests タブで PR を作成する', done: hasPr },
      {
        id: 'review-fix',
        label: '管理者Botの差し戻し（v1を追加）を受けて修正＆再Pushする',
        done: Boolean(reviewedPr && (mergedPr || mainHasV1)),
      },
      {
        id: 'merged',
        label: '管理者Botによる承認・自動マージが完了する',
        done: Boolean(mergedPr && mainHasV1),
      },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/** Stage 4（管理者ロール）：届いた2件のPRレビュー */
const STAGE_4: StageDefinition = {
  id: 'stage-4',
  number: 4,
  title: '届いた2件のPRレビュー',
  subtitle: '管理者ロールとして差分を精査し、安全なPRをマージ・危険なPRを差し戻そう',
  role: 'maintainer',
  xpReward: 250,
  repoName: 'shop-frontend',
  defaultTab: 'pulls',
  commandsLearned: ['Files changed', 'Request changes', 'Merge pull request'],
  story:
    'ここからは「管理者ロール（守る側）」へ切り替えです！2件のPRが届いています。必ず両方の `Files changed` タブで差分を確認しましょう。安全なCSS修正PRはマージし、セキュリティ問題（秘密鍵の直書き！）があるPRは `Request changes` で差し戻し、開発者Botの修正Pushを再確認してからマージしてください。',
  clearSummary:
    '管理者として Unified Diff を精査し、秘密鍵の流出を未然に防ぐコードレビューと安全なマージ判断を実践できました！',
  hints: [
    'ステップ1: Pull requests タブで PR #1（ボタンCSS修正）を開き、`Files changed` で安全を確認したら「Merge pull request」でマージします。',
    'ステップ2: PR #2（決済API設定）を開き、`Files changed` を確認すると `STRIPE_SECRET_KEY = "sk_live_..."` の秘密鍵直書きが見つかります。「Request changes」で修正を依頼しましょう。',
    'ステップ3: 開発者Bot（dev-taro）が即座に環境変数へ修正したコミットを再Pushします。`Files changed` で秘密鍵が消えたことを確認して「Merge pull request」を押せばクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'shop-frontend',
      initialMessage: 'chore: ショップフロントエンド初期構築',
      files: {
        'styles.css':
          '.buy-button {\n  background-color: #238636;\n  color: #ffffff;\n  padding: 8px 14px;\n  border-radius: 6px;\n}\n',
        'config.ts':
          'export const SHOP_NAME = "GitRole Store";\nexport const CURRENCY = "JPY";\n',
        'README.md':
          '# Shop Frontend\n\n管理者ロールとして Pull requests タブに届いている 2 件の PR をレビューしてください。\n',
      },
    });

    // PR #1: 安全なCSS修正ブランチをリモートへ作成
    repo = commitDirectlyToRemote(repo, {
      branch: 'fix/button-style',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'fix: 購入ボタンのホバー視認性と余白を改善',
      patchFiles: {
        'styles.css':
          '.buy-button {\n  background-color: #238636;\n  color: #ffffff;\n  padding: 10px 18px;\n  border-radius: 6px;\n  font-weight: 600;\n  transition: background-color 0.15s ease;\n}\n\n.buy-button:hover {\n  background-color: #2ea043;\n}\n',
      },
    }).state;

    const pr1 = createPullRequest(repo, {
      title: 'fix: 購入ボタンのホバー視認性と余白を改善',
      description:
        '購入ボタンの押しやすさとホバー時の視認性を改善しました。\nCSS のみの変更です。ご確認お願いします！',
      baseBranch: 'main',
      headBranch: 'fix/button-style',
      author: 'dev-hanako',
    });
    if (pr1.ok) repo = pr1.state;

    // PR #2: 秘密鍵直書きの危険なPRブランチをリモートへ作成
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
      description:
        '決済APIのエンドポイントと認証キー設定を config.ts に追加しました。\n問題なければマージお願いします！',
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
    { label: 'git status', command: 'git status', executeImmediately: true },
  ],
  beforeMergeGuard: (state, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr || pr.headBranch !== 'feat/payment-api') {
      return { allowed: true };
    }
    const headHash = state.remote.branches[pr.headBranch];
    const configContent = headHash ? state.remote.commits[headHash]?.tree['config.ts'] ?? '' : '';
    if (configContent.includes('sk_live_')) {
      return {
        allowed: false,
        reason:
          '⚠️ セキュリティブロック！このPRの config.ts に本番用の秘密鍵（sk_live_...）が直書きされたままです。マージすると認証情報が流出します！Files changed を確認し、「Request changes」で修正を依頼してください。',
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
        body: 'ご確認ありがとうございます！こちらの PR は安全な CSS のみの修正です。`Files changed` に問題がなければそのまま `Merge pull request` でマージしてください！',
      });
      if (!reply.ok) return null;
      return {
        state: reply.state,
        runtime,
        notifications: [
          {
            title: 'dev-hanako からの返信',
            body: 'PR #1 は安全なCSS修正です。内容を確認してマージしましょう。',
            tone: 'info',
          },
        ],
        focusPrNumber: prNumber,
      };
    }

    if (pr.headBranch === 'feat/payment-api' && !runtime.stage4BotFixedSecret) {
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
          '鋭いご指摘ありがとうございます！うっかり秘密鍵を直書きしてしまっていました💦\n直書きを削除し、環境変数 `VITE_PAYMENT_API_KEY` を参照する修正コミットを再Pushしました！\n`Files changed` を再確認のうえ、問題なければマージをお願いします。',
      });

      return {
        state: fixed.state,
        runtime: { ...runtime, stage4BotFixedSecret: true },
        notifications: [
          {
            title: 'dev-taro が修正コミットを再Pushしました！',
            body: 'PR #2 の秘密鍵が環境変数へ修正されました。Files changed を再確認してマージしましょう。',
            tone: 'success',
          },
        ],
        terminalLines: [
          {
            text: '🤖 [dev-taro] PR #2 (feat/payment-api) へ修正コミットをPushしました: 秘密鍵削除 → 環境変数参照',
            tone: 'success',
          },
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
    const mainConfig = remoteMainHash
      ? state.remote.commits[remoteMainHash]?.tree['config.ts'] ?? ''
      : '';
    const isSafeConfig = !mainConfig.includes('sk_live_') && mainConfig.includes('VITE_PAYMENT_API_KEY');

    const items: StageCheckItem[] = [
      {
        id: 'merge-css',
        label: 'PR #1（安全なCSS修正）を確認してマージする',
        done: cssPr?.status === 'merged',
      },
      {
        id: 'reject-secret',
        label: 'PR #2（秘密鍵直書き）を Files changed で見抜き Request changes する',
        done: Boolean(secPr?.everRequestedChanges),
      },
      {
        id: 'merge-fixed',
        label: 'dev-taro の修正コミットを再確認し、PR #2 を安全にマージする',
        done: Boolean(secPr?.everRequestedChanges && secPr?.status === 'merged' && isSafeConfig),
      },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

/** Stage 5（共同開発ロール）：コンフリクト解消 */
const STAGE_5: StageDefinition = {
  id: 'stage-5',
  number: 5,
  title: 'コンフリクト解消',
  subtitle: '別メンバーの先行更新で起きた競合を解消し、Push＆PRマージを完遂しよう',
  role: 'collaborator',
  xpReward: 300,
  repoName: 'release-portal',
  defaultTab: 'code',
  commandsLearned: ['git pull origin main', 'コンフリクト解消', 'git push', 'PRマージ'],
  story:
    '最終ステージ！あなたは共同開発チームの一員です。新ブランチを作成して `release.ts` の `RELEASE_NOTE` を編集・コミットしましょう。作業中に別メンバーBot（teammate-ken）が先に `origin/main` の同じ行を更新します！`git pull origin main` で最新を取り込んでコンフリクトを解消し、コミット＆Push → PR作成＆マージまでやり遂げてください。',
  clearSummary:
    'チーム開発で避けて通れないマージコンフリクトを検出し、コードを統合してマージコミット・PRマージまで安全に完了しました！',
  hints: [
    'ステップ1: `git switch -c feature/release-note` → Code タブで `release.ts` の `RELEASE_NOTE` を書き換えて保存 → `git add .` → `git commit -m "docs: リリースノートを更新"`。',
    'ステップ2: teammate-ken が `origin/main` を更新した通知が出たら、`git pull origin main` を実行します。`release.ts` にコンフリクトが発生します！',
    'ステップ3: Code タブで `release.ts` の `<<<<<<< HEAD` / `=======` / `>>>>>>> origin/main` の3行を削除し、必要な文言に整理して保存 → `git add release.ts` → `git commit -m "merge: コンフリクトを解消"` → `git push -u origin feature/release-note` → Pull requests タブでPRを作成＆マージすれば全ステージ制覇です！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'release-portal',
      initialMessage: 'chore: リリースポータル初期版',
      files: {
        'release.ts':
          'export const APP_TITLE = "GitRole Portal";\nexport const VERSION = "2.0.0";\nexport const RELEASE_NOTE = "初期リリースノート";\nexport const TEAM = "core-engineering";\n',
        'README.md':
          '# Release Portal\n\n1. 作業ブランチを作成し release.ts の RELEASE_NOTE を更新してコミット\n2. 別メンバーが origin/main を更新したら git pull origin main を実行\n3. コンフリクトを解消してコミット＆Push → PR作成＆マージ！\n',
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
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (current === 'main') {
      return [
        { label: 'git switch -c feature/release-note', command: 'git switch -c feature/release-note', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (runtime.stage5BotPushed && state.conflictsEncountered === 0) {
      return [
        { label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
      ];
    }
    if (state.conflictsEncountered > 0) {
      return [
        { label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "docs: リリースノートを更新"', command: 'git commit -m "docs: リリースノートを更新"', executeImmediately: false },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (runtime.stage5BotPushed) return null;
    if (result.action !== 'commit' || result.exitCode !== 0) return null;

    const currentBranch = getCurrentBranch(state);
    if (!currentBranch || currentBranch === 'main') return null;

    // プレイヤーが変更した release.ts の行に合わせて、確実に3-wayコンフリクトが発生する先行コミットを origin/main へ積む
    const remoteMainHash = state.remote.branches['main'];
    const baseRelease =
      (remoteMainHash ? state.remote.commits[remoteMainHash]?.tree['release.ts'] : undefined) ?? '';
    const playerRelease = state.workingDir['release.ts'] ?? baseRelease;

    const baseLines = baseRelease.replace(/\r\n/g, '\n').split('\n');
    const playerLines = playerRelease.replace(/\r\n/g, '\n').split('\n');

    // RELEASE_NOTE 行が変更されていれば同じ行を別メンバーが更新、もし別行を変更していればその行も更新する
    const nextRemoteLines = [...baseLines];
    let updatedTarget = false;
    const noteIdx = nextRemoteLines.findIndex((l) => l.includes('RELEASE_NOTE'));
    if (noteIdx !== -1 && playerLines[noteIdx] !== baseLines[noteIdx]) {
      nextRemoteLines[noteIdx] =
        'export const RELEASE_NOTE = "v2.0.0 緊急セキュリティ修正（teammate-ken）";';
      updatedTarget = true;
    } else {
      // プレイヤーが編集した別行を探してそこを競合させる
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
        'export const RELEASE_NOTE = "v2.0.0 緊急セキュリティ修正（teammate-ken）";';
    }

    const updated = commitDirectlyToRemote(state, {
      branch: 'main',
      author: 'teammate-ken',
      authorRole: 'チームメンバーBot',
      message: 'fix: リリースノートへ緊急セキュリティ修正を追記',
      patchFiles: {
        'release.ts': nextRemoteLines.join('\n'),
      },
    });

    return {
      state: updated.state,
      runtime: { ...runtime, stage5BotPushed: true },
      notifications: [
        {
          title: '別メンバーが origin/main を先に更新しました！',
          body: 'teammate-ken が release.ts を更新しました。ターミナルで `git pull origin main` を実行して最新を取り込みましょう。',
          tone: 'warning',
        },
      ],
      terminalLines: [
        {
          text: '📢 [チーム通知] teammate-ken が origin/main の release.ts を更新しました！',
          tone: 'warning',
        },
        {
          text: '💡 最新を取り込むため `git pull origin main` を実行してください（コンフリクトが発生します）。',
          tone: 'info',
        },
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
    const mainIsCleanOfMarkers = treeHasNoConflictMarkers(remoteMainTree);

    const items: StageCheckItem[] = [
      {
        id: 'feature-commit',
        label: '作業ブランチで release.ts を編集してコミットする',
        done: hasFeatureCommit && Boolean(runtime.stage5BotPushed),
      },
      {
        id: 'resolve-conflict',
        label: 'git pull origin main で衝突を解消しマージコミットを完了する',
        done: hasResolvedMergeCommit,
      },
      {
        id: 'push-pr',
        label: 'コンフリクト解消後に git push して PR を作成する',
        done: Boolean(hasResolvedMergeCommit && pushedFeaturePr),
      },
      {
        id: 'merge-pr',
        label: 'PR を main へマージして完了する（マーカー残なし）',
        done: Boolean(hasResolvedMergeCommit && mergedPr && mainIsCleanOfMarkers),
      },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const STAGES: ReadonlyArray<StageDefinition> = [
  STAGE_1,
  STAGE_2,
  STAGE_3,
  STAGE_4,
  STAGE_5,
];

export const STAGE_IDS_IN_ORDER: string[] = STAGES.map((s) => s.id);

export function getStageById(stageId: string): StageDefinition | undefined {
  return STAGES.find((s) => s.id === stageId);
}
