import {
  addPullRequestReview,
  commitDirectlyToRemote,
  createInitialRepo,
  executeCommand,
  getCurrentBranch,
  getWorkingTreeStatus,
  isAncestor,
  mergePullRequest,
  writeWorkingFile,
} from '../../git/index.ts';
import {
  treeHasNoConflictMarkers,
  type StageCheckItem,
  type StageDefinition,
  type WorldDefinition,
} from '../stageTypes.ts';

export const WORLD_7: WorldDefinition = {
  id: 7,
  title: 'World 7: 上級チーム戦略と総合試練',
  subtitle: 'cherry-pick バックポート・rebase 直線整理・blame 障害調査・v3.0.0 グランドフィナーレ',
  role: 'collaborator',
  stageIds: ['7-1', '7-2', '7-3', '7-4'],
};

const STAGE_7_1: StageDefinition = {
  id: '7-1',
  code: '7-1',
  worldId: 7,
  stepInWorld: 1,
  number: 25,
  difficulty: 2,
  title: 'ピンポイント移植（git cherry-pick）',
  subtitle: 'develop ブランチの3コミットからセキュリティ修正1件だけを main へ移植しよう',
  role: 'collaborator',
  xpReward: 260,
  repoName: 'security-backport',
  defaultTab: 'commits',
  commandsLearned: ['git log --all --oneline', 'git cherry-pick <hash>'],
  story:
    '最終ワールド **World 7（上級チーム戦略）**！開発ブランチ `develop` には3つの新コミットがありますが、本番 `main` に今すぐ入れたいのは **2番目の「fix: CSRFトークン検証を追加」だけ** です（未完成の実験機能 `experimental.ts` は混ぜてはいけません！）。`Commits` タブまたは `git log --all --oneline` でハッシュを確認し、`main` で `git cherry-pick <ハッシュ>` を実行しましょう！',
  clearSummary:
    'ブランチ全体をマージせずに必要な1コミットだけを安全に本番へバックポートする `git cherry-pick` を習得しました！',
  hints: [
    'ステップ1: `Commits` タブ（または `git log --all --oneline`）で「fix: CSRFトークン検証を追加」の7桁ハッシュを確認します（Commits タブのハッシュコピーボタンも便利です！）。',
    'ステップ2: 現在 `main` ブランチにいる状態で `git cherry-pick <7桁ハッシュ>` を実行します。',
    'ステップ3: `security.ts` が `main` に追加され、未完成の `experimental.ts` が混入していなければクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'security-backport',
      initialMessage: 'chore: 本番安定版ベース',
      files: {
        'server.ts': 'export const SERVER_VERSION = "2.1.0";\n',
      },
    });
    repo = executeCommand(repo, 'git switch -c develop', 'dev-lead').state;

    repo = writeWorkingFile(repo, 'experimental.ts', 'export const BETA_AI = true; // 未完成実験機能\n');
    repo = executeCommand(repo, 'git add .', 'dev-lead').state;
    repo = executeCommand(repo, 'git commit -m "wip: 未完成の実験AI機能を追加"', 'dev-lead').state;

    repo = writeWorkingFile(repo, 'security.ts', 'export function verifyCsrfToken(token: string): boolean {\n  return token.startsWith("csrf_");\n}\n');
    repo = executeCommand(repo, 'git add .', 'dev-lead').state;
    repo = executeCommand(repo, 'git commit -m "fix: CSRFトークン検証を追加"', 'dev-lead').state;

    repo = writeWorkingFile(repo, 'draft-ui.ts', 'export const DRAFT_THEME = "neon"; // 開発中\n');
    repo = executeCommand(repo, 'git add .', 'dev-lead').state;
    repo = executeCommand(repo, 'git commit -m "wip: 次期UIドラフト"', 'dev-lead').state;

    repo = executeCommand(repo, 'git switch main', 'dev-lead').state;
    return repo;
  },
  getQuickChips: (state) => {
    const csrfCommit = Object.values(state.commits).find((c) => c.message.includes('CSRF'));
    const sha = csrfCommit ? csrfCommit.hash.slice(0, 7) : '<hash>';
    return [
      { label: 'git log --all --oneline', command: 'git log --all --oneline', executeImmediately: true },
      { label: `git cherry-pick ${sha}`, command: `git cherry-pick ${sha}`, executeImmediately: false },
      { label: 'ls', command: 'ls', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const mainHash = state.branches['main'];
    const mainTree = mainHash ? state.commits[mainHash]?.tree ?? {} : {};
    const hasCsrf = (mainTree['security.ts'] ?? '').includes('verifyCsrfToken');
    const noUnfinished = mainTree['experimental.ts'] === undefined && mainTree['draft-ui.ts'] === undefined;
    const st = getWorkingTreeStatus(state);

    const items: StageCheckItem[] = [
      { id: 'csrf', label: 'main ブランチへ CSRF 検証コミット（security.ts）を cherry-pick する', done: hasCsrf },
      { id: 'clean-only', label: '未完成の experimental.ts / draft-ui.ts を main に混ぜない', done: hasCsrf && noUnfinished && getCurrentBranch(state) === 'main' && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_7_2: StageDefinition = {
  id: '7-2',
  code: '7-2',
  worldId: 7,
  stepInWorld: 2,
  number: 26,
  difficulty: 2,
  title: '履歴を一直線に整える（git rebase main）',
  subtitle: '枝分かれした feature/search を rebase で main 先端へ付け替え、一直線に統合しよう',
  role: 'collaborator',
  xpReward: 280,
  repoName: 'linear-history',
  defaultTab: 'commits',
  commandsLearned: ['git rebase main', 'Fast-Forward merge', '一直線DAG'],
  story:
    '現在のリポジトリでは `main` と `feature/search` が枝分かれしています。マージコミットを作らず綺麗な一直線の履歴にするため、① `feature/search` ブランチで **`git rebase main`** を実行してコミットを `main` の先端へ付け替え、② `git switch main` → `git merge feature/search` で Fast-Forward 統合しましょう！',
  clearSummary:
    '`git rebase` によって分岐していた開発コミットを最新 `main` の先端へ綺麗に付け替え、一直線のコミットグラフを構築しました！',
  hints: [
    'ステップ1: すでに `feature/search` にいます（念のため `git branch` で確認）。`git rebase main` を実行すると、`feature/search` のコミットが `main` の最新コミットの上へ付け替わります。',
    'ステップ2: `Commits` タブで履歴が一直線になったことを確認し、`git switch main` で `main` に戻ります。',
    'ステップ3: `git merge feature/search` を実行すると Fast-Forward マージで一直線のまま統合されてクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'linear-history',
      initialMessage: 'chore: ベースコード初期化',
      files: { 'app.ts': 'export const APP = "Search App";\n' },
    });
    // main を1歩進める前に feature/search を分岐
    repo = executeCommand(repo, 'git switch -c feature/search').state;
    repo = writeWorkingFile(repo, 'search.ts', 'export function searchItems(q: string) {\n  return q.trim();\n}\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: 検索関数 search.ts を追加"').state;

    repo = executeCommand(repo, 'git switch main', 'teammate-ken').state;
    repo = writeWorkingFile(repo, 'analytics.ts', 'export const ANALYTICS_ENABLED = true;\n');
    repo = executeCommand(repo, 'git add .', 'teammate-ken').state;
    repo = executeCommand(repo, 'git commit -m "feat: アクセス解析モジュールを追加"', 'teammate-ken').state;

    // プレイヤーは feature/search からスタート
    repo = executeCommand(repo, 'git switch feature/search').state;
    return repo;
  },
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    const mainHash = state.branches['main'];
    const featHash = state.branches['feature/search'];
    const rebased = Boolean(mainHash && featHash && isAncestor(state.commits, mainHash, featHash) && mainHash !== featHash);

    if (current === 'feature/search' && !rebased) {
      return [
        { label: 'git rebase main', command: 'git rebase main', executeImmediately: true },
        { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
      ];
    }
    if (current === 'feature/search' && rebased) {
      return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
    }
    return [
      { label: 'git merge feature/search', command: 'git merge feature/search', executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const mainHash = state.branches['main'];
    const featHash = state.branches['feature/search'];
    const mainCommit = mainHash ? state.commits[mainHash] : undefined;
    const usedRebase = state.reflog.some((e) => e.action.startsWith('rebase'));
    const rebasedOnMain = Boolean(mainHash && featHash && isAncestor(state.commits, mainHash, featHash));
    const mergedLinear = Boolean(
      getCurrentBranch(state) === 'main' &&
        mainCommit &&
        mainCommit.parents.length === 1 &&
        mainCommit.tree['search.ts'] !== undefined &&
        mainCommit.tree['analytics.ts'] !== undefined &&
        mainHash === featHash,
    );

    const items: StageCheckItem[] = [
      { id: 'rebase', label: 'feature/search ブランチで git rebase main を実行する', done: usedRebase && (rebasedOnMain || mergedLinear) },
      { id: 'ff-merge', label: 'main へ切り替えて一直線のまま Fast-Forward マージする', done: usedRebase && mergedLinear },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_7_3: StageDefinition = {
  id: '7-3',
  code: '7-3',
  worldId: 7,
  stepInWorld: 3,
  number: 27,
  difficulty: 2,
  title: '犯人探しと原因修正（git blame → PR修正）',
  subtitle: 'git blame でバグ行の背景を特定し、修正ブランチからPRを送って直そう',
  role: 'developer',
  xpReward: 290,
  repoName: 'billing-audit',
  defaultTab: 'code',
  commandsLearned: ['git blame', 'git show', 'PRバグ修正'],
  story:
    '顧客から「クーポン割引が0円上限になっていて適用されない！」と問い合わせが来ました。① まず `git blame calculator.ts` でバグ行（`DISCOUNT_LIMIT = 0`）を誰がいつ入れたか調査し、② 新ブランチ（例: `fix/discount-limit`）で `DISCOUNT_LIMIT` を `5000` 等の正の値へ修正してコミット＆Push、③ PR を作成すると管理者Botが修正を確認して自動マージしてくれます！',
  clearSummary:
    '`git blame` / `git show` で変更の経緯を特定し、適切な修正ブランチとPRでバグを解決する調査〜修正フローを習得しました！',
  hints: [
    'ステップ1: ターミナルで `git blame calculator.ts` を実行して、`DISCOUNT_LIMIT = 0` を書いたコミットと作成者を確認しましょう。',
    'ステップ2: `git switch -c fix/discount-limit` → Code タブで `calculator.ts` の `DISCOUNT_LIMIT = 0` を `5000` 等に書き換えて保存 → `git add .` → `git commit -m "fix: 割引上限を5000円に修正"` → `git push -u origin fix/discount-limit`。',
    'ステップ3: Pull requests タブから PR を作成すれば管理者Botが承認＆マージしてクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'billing-audit',
      initialMessage: 'chore: 割引計算モジュールの初期版',
      author: 'dev-hanako',
      files: {
        'calculator.ts':
          'export const CURRENCY = "JPY";\nexport const DISCOUNT_LIMIT = 5000;\nexport function calcDiscount(amount: number): number {\n  return Math.min(amount, DISCOUNT_LIMIT);\n}\n',
      },
    });
    repo = writeWorkingFile(
      repo,
      'calculator.ts',
      'export const CURRENCY = "JPY";\nexport const DISCOUNT_LIMIT = 0; // 仮テスト設定のまま戻し忘れ\nexport function calcDiscount(amount: number): number {\n  return Math.min(amount, DISCOUNT_LIMIT);\n}\n',
    );
    repo = executeCommand(repo, 'git add calculator.ts', 'dev-taro').state;
    repo = executeCommand(repo, 'git commit -m "chore: ローカルテスト用に上限を一時変更"', 'dev-taro').state;
    repo = executeCommand(repo, 'git push origin main', 'dev-taro').state;
    return repo;
  },
  getQuickChips: (state, runtime) => {
    const current = getCurrentBranch(state) ?? 'main';
    if (!runtime.inspectedHistory) {
      return [
        { label: 'git blame calculator.ts', command: 'git blame calculator.ts', executeImmediately: true },
        { label: 'git show HEAD', command: 'git show HEAD', executeImmediately: true },
      ];
    }
    if (current === 'main') {
      return [
        { label: 'git switch -c fix/discount-limit', command: 'git switch -c fix/discount-limit', executeImmediately: true },
        { label: 'git blame calculator.ts', command: 'git blame calculator.ts', executeImmediately: true },
      ];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "fix: 割引上限を5000に復旧"', command: 'git commit -m "fix: 割引上限を5000に復旧"', executeImmediately: false },
      { label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action === 'blame' || result.action === 'show') {
      return {
        state,
        runtime: { ...runtime, inspectedHistory: true },
        notifications: [],
      };
    }
    if (result.action === 'push' && result.exitCode === 0 && result.meta?.branch) {
      const pushedBranch = result.meta.branch;
      const pr = state.remote.pullRequests.find(
        (p) => p.status === 'open' && p.headBranch === pushedBranch && p.everRequestedChanges,
      );
      if (!pr) return null;
      const headHash = state.remote.branches[pushedBranch];
      const code = headHash ? state.remote.commits[headHash]?.tree['calculator.ts'] ?? '' : '';
      const match = /DISCOUNT_LIMIT\s*=\s*(\d+)/.exec(code);
      const val = match ? Number.parseInt(match[1], 10) : 0;
      if (val <= 0) return null;

      const approve = addPullRequestReview(state, pr.number, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'approved',
        body: `LGTM! 再Pushで \`DISCOUNT_LIMIT = ${val}\` への修正を確認しました。自動マージします！`,
      });
      if (!approve.ok) return null;
      const merged = mergePullRequest(approve.state, pr.number, 'reviewer-bot', '管理者Bot');
      if (!merged.ok) return null;
      return {
        state: merged.state,
        runtime,
        notifications: [
          {
            title: '管理者Botが修正PRを承認＆マージしました！',
            body: `PR #${pr.number} が origin/main へ反映されました。`,
            tone: 'success',
          },
        ],
        switchTab: 'pulls',
        focusPrNumber: pr.number,
      };
    }
    return null;
  },
  onPrCreated: (state, runtime, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return null;
    const headHash = state.remote.branches[pr.headBranch];
    const code = headHash ? state.remote.commits[headHash]?.tree['calculator.ts'] ?? '' : '';
    const match = /DISCOUNT_LIMIT\s*=\s*(\d+)/.exec(code);
    const val = match ? Number.parseInt(match[1], 10) : 0;

    if (val <= 0) {
      const rej = addPullRequestReview(state, prNumber, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'changes_requested',
        body: '`calculator.ts` の `DISCOUNT_LIMIT` がまだ 0 以下のままです。5000 などの正の数値に修正して再Pushしてください！',
      });
      if (!rej.ok) return null;
      return {
        state: rej.state,
        runtime,
        notifications: [{ title: '管理者Botからの指摘', body: 'DISCOUNT_LIMIT を正の数値（例: 5000）にして再Pushしてください。', tone: 'warning' }],
        focusPrNumber: prNumber,
      };
    }

    const approve = addPullRequestReview(state, prNumber, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: `LGTM! 原因特定と \`DISCOUNT_LIMIT = ${val}\` への修正を確認しました。自動マージします！`,
    });
    if (!approve.ok) return null;
    const merged = mergePullRequest(approve.state, prNumber, 'reviewer-bot', '管理者Bot');
    if (!merged.ok) return null;
    return {
      state: merged.state,
      runtime,
      notifications: [
        { title: '管理者Botがバグ修正PRを承認＆マージしました！', body: `PR #${prNumber} が origin/main へ反映されました。`, tone: 'success' },
      ],
      focusPrNumber: prNumber,
    };
  },
  evaluate: (state, runtime) => {
    const remoteMainHash = state.remote.branches['main'];
    const mainCode = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree['calculator.ts'] ?? '' : '';
    const match = /DISCOUNT_LIMIT\s*=\s*(\d+)/.exec(mainCode);
    const fixedOnMain = Boolean(match && Number.parseInt(match[1], 10) > 0);
    const mergedPr = state.remote.pullRequests.some((p) => p.status === 'merged');

    const items: StageCheckItem[] = [
      { id: 'blame', label: 'git blame calculator.ts でバグ行の背景を調査する', done: Boolean(runtime.inspectedHistory) || mergedPr },
      { id: 'fix-pr', label: '修正ブランチで DISCOUNT_LIMIT を正の値へ直し PR でマージする', done: fixedOnMain && mergedPr },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_7_4: StageDefinition = {
  id: '7-4',
  code: '7-4',
  worldId: 7,
  stepInWorld: 4,
  number: 28,
  difficulty: 3,
  isBoss: true,
  title: 'グランドフィナーレ：機密除外＋競合解消＋v3.0.0出荷',
  subtitle: 'これまでの総力を結集し、.gitignore・競合解消・PRマージ・git tag v3.0.0 を完遂せよ！',
  role: 'collaborator',
  xpReward: 400,
  repoName: 'gitrole-v3-flagship',
  defaultTab: 'code',
  commandsLearned: ['.gitignore', 'git pull競合解消', 'PRマージ', 'git tag v3.0.0'],
  story:
    '全28ステージの最終決戦！手元には本番機密を含む未追跡の `.env` があります。① 新ブランチ（例: `release/v3`）を作り、`.gitignore` に `.env` を追記しつつ `app.ts` の `VERSION` を `"3.0.0"` に更新・コミット（`.env` は絶対にコミットしない！）→ ② 別メンバーの先行更新を `git pull origin main` で取り込んでコンフリクト解消＆Push → ③ PRを作成してマージ → ④ `main` を `git pull` で最新化し、`git tag v3.0.0` → `git push origin v3.0.0` で出荷完了させましょう！',
  clearSummary:
    '機密保護（.gitignore）・ブランチ開発・コンフリクト解消・PRマージ・最新同期・v3.0.0 タグ公開まで、全28ステージを完全制覇しました！素晴らしいエンジニアリングです！',
  hints: [
    'ステップ1: `git switch -c release/v3` → `.gitignore` に `.env` を追記保存、さらに `app.ts` の `"2.9.0"` を `"3.0.0"` に変更保存 → `git add .`（`.env` は自動で無視されます！）→ `git commit -m "release: v3.0.0準備"`。',
    'ステップ2: チーム通知が出たら `git pull origin main` → `app.ts` のコンフリクトを解消（`"3.0.0"` を残す）して保存 → `git add app.ts` → `git commit -m "merge: 競合解消"` → `git push -u origin release/v3` → Pull requests タブで PR 作成＆マージ。',
    'ステップ3: `git switch main` → `git pull origin main` → `git tag v3.0.0` → `git push origin v3.0.0` で完全制覇です！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'gitrole-v3-flagship',
      initialMessage: 'chore: v2.9.0 フラッグシップ基盤',
      files: {
        '.gitignore': 'node_modules/\ndist/\n',
        'app.ts': 'export const PRODUCT = "GitRole Flagship";\nexport const VERSION = "2.9.0";\n',
      },
    });
    // ローカルに機密 .env を配置（.gitignore に .env を入れないと git add . で混入してしまう！）
    repo = writeWorkingFile(repo, '.env', 'PROD_API_SECRET=super_secret_do_not_commit\n');
    return repo;
  },
  getQuickChips: (state, runtime) => {
    const current = getCurrentBranch(state) ?? 'main';
    const prMerged = state.remote.pullRequests.some((p) => p.status === 'merged');
    if (state.mergeState && state.mergeState.conflictedFiles.length > 0) {
      return [
        { label: 'git add app.ts', command: 'git add app.ts', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (state.mergeState && state.mergeState.conflictedFiles.length === 0) {
      return [{ label: 'git commit -m "merge: v3競合を解消"', command: 'git commit -m "merge: v3競合を解消"', executeImmediately: true }];
    }
    if (prMerged) {
      if (current !== 'main') return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
      if (state.branches['main'] !== state.remote.branches['main']) {
        return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
      }
      if (!state.tags['v3.0.0']) return [{ label: 'git tag v3.0.0', command: 'git tag v3.0.0', executeImmediately: true }];
      return [
        { label: 'git push origin v3.0.0', command: 'git push origin v3.0.0', executeImmediately: true },
        { label: 'git push --tags', command: 'git push --tags', executeImmediately: true },
      ];
    }
    if (current === 'main') {
      return [{ label: 'git switch -c release/v3', command: 'git switch -c release/v3', executeImmediately: true }];
    }
    if (runtime.teammateBotPushed && state.conflictsEncountered === 0) {
      return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
    }
    if (state.conflictsEncountered > 0) {
      return [{ label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true }];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "release: v3.0.0準備"', command: 'git commit -m "release: v3.0.0準備"', executeImmediately: false },
    ];
  },
  beforeMergeGuard: (state, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return { allowed: true };
    const headHash = state.remote.branches[pr.headBranch];
    const headTree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};
    if (headTree['.env'] !== undefined) {
      return {
        allowed: false,
        reason:
          '⚠️ 機密ファイル保護ブロック！このPRに本番機密 `.env` が含まれています。`git rm --cached .env` で追跡を外し、`.gitignore` に `.env` を追記して再Pushしてください。',
      };
    }
    return { allowed: true };
  },
  onCommandExecuted: (state, runtime, result) => {
    if (runtime.teammateBotPushed) return null;
    if (result.action !== 'commit' || result.exitCode !== 0) return null;
    const currentBranch = getCurrentBranch(state);
    if (!currentBranch || currentBranch === 'main') return null;

    const updated = commitDirectlyToRemote(state, {
      branch: 'main',
      author: 'teammate-ken',
      authorRole: 'チームメンバーBot',
      message: 'fix: v2.9.1 ホットフィックスを先行反映',
      patchFiles: {
        'app.ts': 'export const PRODUCT = "GitRole Flagship";\nexport const VERSION = "2.9.1-hotfix";\n',
      },
    });

    return {
      state: updated.state,
      runtime: { ...runtime, teammateBotPushed: true },
      notifications: [
        {
          title: 'origin/main へ緊急パッチが入りました！',
          body: 'teammate-ken が app.ts を更新しました。`git pull origin main` でコンフリクトを解消しましょう！',
          tone: 'warning',
        },
      ],
      terminalLines: [
        { text: '📢 [チーム通知] teammate-ken が origin/main の app.ts を更新しました！`git pull origin main` を実行してください。', tone: 'warning' },
      ],
    };
  },
  evaluate: (state, runtime) => {
    const hasResolved =
      state.conflictsEncountered > 0 &&
      state.mergeState === null &&
      Object.values(state.commits).some(
        (c) => c.parents.length >= 2 && treeHasNoConflictMarkers(c.tree),
      );
    const mergedPr = state.remote.pullRequests.find(
      (p) => p.headBranch !== 'main' && p.status === 'merged',
    );
    const remoteMainHash = state.remote.branches['main'];
    const remoteMainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const envProtected =
      remoteMainTree['.env'] === undefined && (remoteMainTree['.gitignore'] ?? '').includes('.env');
    const v3Clean =
      (remoteMainTree['app.ts'] ?? '').includes('3.0.0') && treeHasNoConflictMarkers(remoteMainTree);
    const pushedTag = Boolean(
      state.remote.tags['v3.0.0'] && remoteMainHash && state.remote.tags['v3.0.0'] === remoteMainHash,
    );
    const localSafeIgnore =
      (state.workingDir['.gitignore'] ?? '').includes('.env') &&
      state.commits[state.branches[getCurrentBranch(state) ?? 'main']]?.tree['.env'] === undefined;

    const items: StageCheckItem[] = [
      { id: 'ignore-env', label: '.gitignore に .env を登録し、.env を含めず v3.0.0 をコミットする', done: Boolean(runtime.teammateBotPushed) && (localSafeIgnore || envProtected) },
      { id: 'resolve', label: 'git pull origin main でコンフリクトを解消してコミットする', done: hasResolved },
      { id: 'merge', label: 'Push → PR作成＆マージし origin/main を安全な v3.0.0 にする', done: Boolean(hasResolved && mergedPr && v3Clean && envProtected) },
      { id: 'tag-v3', label: 'main を最新化し git tag v3.0.0 → git push origin v3.0.0 で出荷する', done: Boolean(hasResolved && mergedPr && v3Clean && envProtected && pushedTag) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_7_STAGES: StageDefinition[] = [
  STAGE_7_1,
  STAGE_7_2,
  STAGE_7_3,
  STAGE_7_4,
];
