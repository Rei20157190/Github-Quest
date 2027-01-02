import {
  addPullRequestReview,
  commitDirectlyToRemote,
  createInitialRepo,
  createPullRequest,
  executeCommand,
  getCurrentBranch,
  getHeadCommitHash,
  getWorkingTreeStatus,
  isAncestor,
  mergePullRequest,
  shortHash,
  writeWorkingFile,
} from '../../git/index.ts';
import {
  countCommitsFromRoot,
  type StageCheckItem,
  type StageDefinition,
  type WorldDefinition,
} from '../stageTypes.ts';

export const WORLD_8: WorldDefinition = {
  id: 8,
  title: 'World 8: 高速バグ探索と履歴コントロール',
  subtitle: 'ブランチ改名＆-D強制削除・pull --rebase＆force-with-lease・clean＆squash・git bisect 二分探索',
  role: 'developer',
  stageIds: ['8-1', '8-2', '8-3', '8-4'],
};

const STAGE_8_1: StageDefinition = {
  id: '8-1',
  code: '8-1',
  worldId: 8,
  stepInWorld: 1,
  number: 29,
  difficulty: 1,
  title: 'ブランチ改名と安全/強制削除（-m / -d / -D）',
  subtitle: '誤字ブランチを -m で改名し、未マージの実験ブランチを -D で安全に片付けよう',
  role: 'solo',
  xpReward: 240,
  repoName: 'branch-hygiene',
  defaultTab: 'code',
  commandsLearned: ['git branch -m', 'git branch -d', 'git branch -D'],
  story:
    '新ワールド **World 8（履歴コントロール）**！現在スペルミスのブランチ `feture/login` にいます。さらに未マージのボツ実験ブランチ `exp/broken-idea` も残っています。① `git branch -m feature/login` で正しい名前に改名 → ② `main` へ切り替えて `feature/login` をマージし `git branch -d feature/login` で削除 → ③ 未マージの `exp/broken-idea` を **`git branch -D exp/broken-idea`** で強制削除してクリーンに整えましょう！',
  clearSummary:
    '誤字ブランチの改名（`git branch -m`）と、マージ済み安全削除（`-d`）対 未マージ強制削除（`-D`）の違いを実戦で習得しました！',
  hints: [
    'ステップ1: まず `git branch -m feature/login` を実行して現在のブランチ名を修正します。',
    'ステップ2: `git switch main` → `git merge feature/login` → `git branch -d feature/login` で統合＆削除します。',
    'ステップ3: `exp/broken-idea` は未マージなので `-d` では保護ブロックされます。`git branch -D exp/broken-idea` で強制削除すればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'branch-hygiene',
      initialMessage: 'chore: 認証基盤の初期版',
      files: {
        'app.ts': 'export const APP = "Branch Hygiene";\n',
      },
    });
    // ボツ実験ブランチ（未マージ）
    repo = executeCommand(repo, 'git switch -c exp/broken-idea').state;
    repo = writeWorkingFile(repo, 'broken.ts', '// 没になった実験コード\nexport const BROKEN = true;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "wip: 没アイデアの実験"').state;

    // 誤字のある機能ブランチ
    repo = executeCommand(repo, 'git switch main').state;
    repo = executeCommand(repo, 'git switch -c feture/login').state;
    repo = writeWorkingFile(repo, 'login.ts', 'export function login(id: string) {\n  return id.trim().length > 0;\n}\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: ログイン関数を追加"').state;
    return repo;
  },
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    if (state.branches['feture/login']) {
      return [
        { label: 'git branch', command: 'git branch', executeImmediately: true },
        { label: 'git branch -m feature/login', command: 'git branch -m feature/login', executeImmediately: true },
      ];
    }
    if (current !== 'main') {
      return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
    }
    const mainHasLogin = state.commits[state.branches['main']]?.tree['login.ts'] !== undefined;
    if (!mainHasLogin) {
      return [{ label: 'git merge feature/login', command: 'git merge feature/login', executeImmediately: true }];
    }
    return [
      { label: 'git branch -d feature/login', command: 'git branch -d feature/login', executeImmediately: true },
      { label: 'git branch -D exp/broken-idea', command: 'git branch -D exp/broken-idea', executeImmediately: true },
      { label: 'git branch', command: 'git branch', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const renamed = state.renamedBranches.some(
      (r) => r.from === 'feture/login' && r.to === 'feature/login',
    );
    const mainHash = state.branches['main'];
    const mainTree = mainHash ? state.commits[mainHash]?.tree ?? {} : {};
    const mergedLogin = mainTree['login.ts'] !== undefined && mainTree['broken.ts'] === undefined;
    const deletedFeature = !state.branches['feature/login'] && state.deletedBranches.includes('feature/login');
    const deletedBroken = !state.branches['exp/broken-idea'] && state.deletedBranches.includes('exp/broken-idea');

    const items: StageCheckItem[] = [
      { id: 'rename', label: 'git branch -m feature/login で誤字ブランチを改名する', done: renamed },
      { id: 'merge-login', label: 'main へ feature/login をマージし、git branch -d で削除する', done: renamed && mergedLogin && deletedFeature },
      { id: 'force-del', label: '未マージの exp/broken-idea を git branch -D で強制削除する', done: deletedBroken && mainTree['broken.ts'] === undefined },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_8_2: StageDefinition = {
  id: '8-2',
  code: '8-2',
  worldId: 8,
  stepInWorld: 2,
  number: 30,
  difficulty: 2,
  title: 'pull --rebase と --force-with-lease 安全再Push',
  subtitle: '公開中PRブランチを最新 origin/main 上へリベースし、--force-with-lease で安全に更新しよう',
  role: 'developer',
  xpReward: 280,
  repoName: 'search-cache',
  defaultTab: 'commits',
  commandsLearned: ['git pull --rebase origin main', 'git push --force-with-lease'],
  story:
    'すでに Push して作成済みの PR #1（`feature/search-cache`）に対し、管理者Botから「`origin/main` が先に進んだので、マージコミットを増やさずリベースで一直線にして再Pushして！」と依頼されました。① **`git pull --rebase origin main`** で最新 `origin/main` の先端へコミットを付け替え → ② 通常の `git push` は拒否されるので、安全な **`git push --force-with-lease`** で PR を更新しましょう！',
  clearSummary:
    'リベース後の PR 更新では無条件の `--force` ではなく、他人の更新を誤上書きしない `--force-with-lease` を使うのが現場の鉄則です！',
  hints: [
    'ステップ1: 現在 `feature/search-cache` にいます。`git pull --rebase origin main` を実行すると、最新 `origin/main` を取得して一直線に付け替えます。',
    'ステップ2: 履歴が変わったため通常の `git push` は拒否されます。安全な `git push --force-with-lease`（または `git push --force-with-lease origin feature/search-cache`）を実行しましょう！',
    'ステップ3: 管理者Botが一直線のクリーン履歴を確認して PR #1 を自動マージすればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'search-cache',
      initialMessage: 'chore: 検索キャッシュ基盤を初期化',
      files: {
        'index.ts': 'export const SERVICE = "search-cache";\n',
      },
    });
    repo = executeCommand(repo, 'git switch -c feature/search-cache').state;
    repo = writeWorkingFile(
      repo,
      'cache.ts',
      'export const CACHE_TTL_SEC = 300;\nexport function getCacheKey(q: string) {\n  return `search:${q.trim()}`;\n}\n',
    );
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: 検索結果キャッシュ cache.ts を追加"').state;
    repo = executeCommand(repo, 'git push -u origin feature/search-cache').state;

    const pr = createPullRequest(repo, {
      title: 'feat: 検索結果キャッシュ機能を追加',
      description: 'cache.ts を追加しました。レビューお願いします！',
      baseBranch: 'main',
      headBranch: 'feature/search-cache',
      author: 'you',
    });
    if (pr.ok) {
      repo = pr.state;
      repo = commitDirectlyToRemote(repo, {
        branch: 'main',
        author: 'teammate-ken',
        message: 'feat: メトリクス収集 metrics.ts を origin/main に追加',
        patchFiles: {
          'metrics.ts': 'export const METRICS_ENABLED = true;\n',
        },
      }).state;
      const rev = addPullRequestReview(repo, pr.pr.number, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'changes_requested',
        body: '`origin/main` に `metrics.ts` が先行マージされました。履歴を一直線に保つため、`git pull --rebase origin main` で最新 `main` 上へリベースし、**`git push --force-with-lease`** で安全に再Pushをお願いします！',
      });
      if (rev.ok) repo = rev.state;
    }
    return repo;
  },
  getQuickChips: (state) => {
    const remoteMain = state.remote.branches['main'];
    const featHash = state.branches['feature/search-cache'];
    const rebased = Boolean(
      remoteMain && featHash && isAncestor(state.commits, remoteMain, featHash),
    );
    if (!rebased) {
      return [
        { label: 'git pull --rebase origin main', command: 'git pull --rebase origin main', executeImmediately: true },
        { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
      ];
    }
    return [
      { label: 'git push --force-with-lease', command: 'git push --force-with-lease', executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (
      result.action !== 'push' ||
      result.exitCode !== 0 ||
      result.meta?.branch !== 'feature/search-cache' ||
      !result.meta?.forcePush
    ) {
      return null;
    }
    const pr = state.remote.pullRequests.find(
      (p) => p.status === 'open' && p.headBranch === 'feature/search-cache',
    );
    if (!pr) return null;

    const remoteMain = state.remote.branches['main'];
    const remoteFeat = state.remote.branches['feature/search-cache'];
    const featCommit = remoteFeat ? state.remote.commits[remoteFeat] : undefined;
    const isLinearOnMain = Boolean(
      remoteMain &&
        remoteFeat &&
        featCommit &&
        featCommit.parents.length === 1 &&
        isAncestor(state.remote.commits, remoteMain, remoteFeat),
    );
    if (!isLinearOnMain) return null;

    const approve = addPullRequestReview(state, pr.number, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! 最新 `origin/main` 上への綺麗なリベースと安全な `--force-with-lease` 再Pushを確認しました。自動マージします！',
    });
    if (!approve.ok) return null;
    const merged = mergePullRequest(approve.state, pr.number, 'reviewer-bot', '管理者Bot');
    if (!merged.ok) return null;

    return {
      state: merged.state,
      runtime,
      notifications: [
        {
          title: '管理者Botがリベース済みPRを自動マージしました！',
          body: '一直線の履歴と安全な force-with-lease 更新が確認されました。',
          tone: 'success',
        },
      ],
      terminalLines: [
        { text: '🤖 [reviewer-bot] LGTM! PR #1 を承認＆自動マージしました！', tone: 'success' },
      ],
      switchTab: 'pulls',
      focusPrNumber: pr.number,
    };
  },
  evaluate: (state) => {
    const usedRebase = state.reflog.some((e) => e.action.startsWith('rebase'));
    const forcePushed = state.forcePushedBranches.includes('feature/search-cache');
    const mergedPr = state.remote.pullRequests.some(
      (p) => p.headBranch === 'feature/search-cache' && p.status === 'merged',
    );

    const items: StageCheckItem[] = [
      { id: 'rebase', label: 'git pull --rebase origin main で最新 main 先端へ付け替える', done: usedRebase },
      { id: 'force-push', label: 'git push --force-with-lease で PR ブランチを安全に更新する', done: usedRebase && forcePushed },
      { id: 'merged', label: '管理者Botによる PR #1 自動マージが完了する', done: usedRebase && forcePushed && mergedPr },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_8_3: StageDefinition = {
  id: '8-3',
  code: '8-3',
  worldId: 8,
  stepInWorld: 3,
  number: 31,
  difficulty: 2,
  title: 'git clean 作業掃除と git merge --squash 集約',
  subtitle: '不要な未追跡ファイルを clean -f で掃除し、細かいWIP 3コミットを --squash で1コミットに統合しよう',
  role: 'solo',
  xpReward: 300,
  repoName: 'cart-squash',
  defaultTab: 'code',
  commandsLearned: ['git clean -n / -f', 'git merge --squash', 'git commit -m'],
  story:
    '`main` の作業ディレクトリに未追跡のゴミファイル（`tmp_cache.bak`, `build_draft.tmp`）が散乱しており、さらに `feature/cart` には細かすぎる WIP コミットが3件積まれています。① `git clean -n` で対象を確認し **`git clean -f`** で不要ファイルを一掃 → ② `main` 上で **`git merge --squash feature/cart`** を実行し、`git commit -m "feat: ショッピングカート機能を追加"` で綺麗な1コミットに集約しましょう！',
  clearSummary:
    '`git clean -n / -f` による安全な作業ツリー掃除と、`git merge --squash` で複数のWIPコミットを1つの意味あるコミットへ束ねる整理術を習得しました！',
  hints: [
    'ステップ1: `git clean -n` で削除予定の未追跡ファイルを確認してから `git clean -f` を実行します。',
    'ステップ2: `main` ブランチにいる状態で `git merge --squash feature/cart` を実行します（変更が自動ステージされますが、まだコミットされません）。',
    'ステップ3: `git commit -m "feat: ショッピングカート機能を追加"` を実行すれば、1つのクリーンなコミットとして `main` に統合されてクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'cart-squash',
      initialMessage: 'chore: ECカート基盤を初期化',
      files: {
        'index.ts': 'export const STORE = "GitRole Mart";\n',
      },
    });
    repo = executeCommand(repo, 'git switch -c feature/cart').state;
    repo = writeWorkingFile(repo, 'cart.ts', 'export const items: string[] = [];\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "wip: とりあえずcart.ts作成"').state;

    repo = writeWorkingFile(
      repo,
      'cart.ts',
      'export const items: string[] = [];\nexport function addItem(name: string) {\n  items.push(name);\n}\n',
    );
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "wip: addItem追加（仮）"').state;

    repo = writeWorkingFile(
      repo,
      'cart.ts',
      'export const items: string[] = [];\nexport function addItem(name: string): number {\n  return items.push(name.trim());\n}\nexport function getCount(): number {\n  return items.length;\n}\n',
    );
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "wip: getCount仕上げ＆typo修正"').state;

    repo = executeCommand(repo, 'git switch main').state;
    repo = writeWorkingFile(repo, 'tmp_cache.bak', '// 消すべき一時キャッシュ\n');
    repo = writeWorkingFile(repo, 'build_draft.tmp', '// 消すべきビルド下書き\n');
    return repo;
  },
  getQuickChips: (state) => {
    const hasJunk =
      state.workingDir['tmp_cache.bak'] !== undefined ||
      state.workingDir['build_draft.tmp'] !== undefined;
    if (hasJunk) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git clean -n', command: 'git clean -n', executeImmediately: true },
        { label: 'git clean -f', command: 'git clean -f', executeImmediately: true },
      ];
    }
    const st = getWorkingTreeStatus(state);
    if (st.staged.length > 0) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        {
          label: 'git commit -m "feat: ショッピングカート機能を追加"',
          command: 'git commit -m "feat: ショッピングカート機能を追加"',
          executeImmediately: false,
        },
      ];
    }
    return [
      { label: 'git merge --squash feature/cart', command: 'git merge --squash feature/cart', executeImmediately: true },
      { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action === 'merge' && result.exitCode === 0 && result.meta?.squashMerged) {
      return {
        state,
        runtime: { ...runtime, usedSquashMerge: true },
        notifications: [],
      };
    }
    return null;
  },
  evaluate: (state, runtime) => {
    const cleanedJunk =
      state.workingDir['tmp_cache.bak'] === undefined &&
      state.workingDir['build_draft.tmp'] === undefined &&
      state.cleanedFiles.length >= 2;
    const mainHash = state.branches['main'];
    const mainCommit = mainHash ? state.commits[mainHash] : undefined;
    const mainCount = countCommitsFromRoot(state, mainHash);
    const st = getWorkingTreeStatus(state);

    const squashedCleanly = Boolean(
      runtime.usedSquashMerge &&
        mainCommit &&
        mainCommit.parents.length === 1 &&
        mainCount === 2 &&
        (mainCommit.tree['cart.ts'] ?? '').includes('getCount') &&
        st.isClean,
    );

    const items: StageCheckItem[] = [
      { id: 'clean', label: 'git clean -f で未追跡の一時ファイル（.bak / .tmp）を掃除する', done: cleanedJunk },
      { id: 'squash', label: 'main で git merge --squash feature/cart を実行する', done: Boolean(runtime.usedSquashMerge) },
      { id: 'commit', label: '1つのクリーンなコミットとして main に記録する（コミット総数2件）', done: cleanedJunk && squashedCleanly },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_8_4: StageDefinition = {
  id: '8-4',
  code: '8-4',
  worldId: 8,
  stepInWorld: 4,
  number: 32,
  difficulty: 3,
  isBoss: true,
  title: 'git bisect 二分探索でバグ混入コミットを特定せよ！',
  subtitle: '7コミット連なる履歴から git bisect で原因コミットを突き止め、revert で復旧しよう',
  role: 'solo',
  xpReward: 360,
  repoName: 'bisect-detective',
  defaultTab: 'commits',
  commandsLearned: ['git bisect start', 'git bisect bad / good', 'git bisect reset', 'git revert'],
  story:
    'World 8 ボス戦！`v1.0.0` タグ時点では正常だった `tax.ts`（`price * 1.1`）が、いつの間にか `price * 0.1` に壊れてしまいました！① **`git bisect start`** → **`git bisect bad`** → **`git bisect good v1.0.0`** で二分探索を開始 → ② 自動チェックアウトされる各コミットで `tax.ts` を確認（`* 1.1` なら `git bisect good`、`* 0.1` なら `git bisect bad`）して原因コミットを特定 → ③ **`git bisect reset`** で `main` に戻り、特定した原因コミットを **`git revert <原因SHA>`** で安全に修正しましょう！',
  clearSummary:
    '大量の履歴から O(log N) ステップでバグ混入コミットを特定する `git bisect` と、`git revert` による外科的なバグ復旧を完全マスターし、World 8 を制覇しました！',
  hints: [
    'ステップ1: `git bisect start` → `git bisect bad` → `git bisect good v1.0.0` を実行すると、履歴の中央コミットが自動チェックアウトされます。',
    'ステップ2: Code タブ（または `cat tax.ts`）で `tax.ts` の計算式を確認します。`* 1.1` なら `git bisect good`、`* 0.1` なら `git bisect bad` を繰り返すと `is the first bad commit` と原因ハッシュが特定されます！',
    'ステップ3: `git bisect reset` で `main` へ戻り、`git revert <特定した7桁ハッシュ>` を実行すれば `tax.ts` が `* 1.1` に復旧してクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'bisect-detective',
      initialMessage: 'release: v1.0.0 正常な税率計算リリース',
      author: 'dev-hanako',
      files: {
        'tax.ts': 'export function calcTaxIncluded(price: number): number {\n  return Math.round(price * 1.1);\n}\n',
        'README.md': '# Bisect Detective\n\nv1.0.0 以降に混入した tax.ts のバグを git bisect で特定しよう！\n',
      },
    });
    repo = executeCommand(repo, 'git tag v1.0.0').state;

    repo = writeWorkingFile(repo, 'README.md', '# Bisect Detective\n\n- docs: インストール手順を追記\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "docs: READMEに手順を追記"', 'dev-hanako').state;

    repo = writeWorkingFile(repo, 'style.css', '.price { font-weight: bold; }\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "style: 価格表示スタイルを追加"', 'dev-yuka').state;

    // 4番目のコミットでひっそりバグ混入（* 1.1 -> * 0.1）
    repo = writeWorkingFile(
      repo,
      'tax.ts',
      'export function calcTaxIncluded(price: number): number {\n  // リファクタ時のタイプミスで 1.1 が 0.1 に！\n  return Math.round(price * 0.1);\n}\n',
    );
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "refactor: 税計算ヘルパーを整理"', 'dev-taro').state;

    repo = writeWorkingFile(repo, 'footer.ts', 'export const FOOTER = "GitRole Store";\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: フッター定数を追加"', 'dev-hanako').state;

    repo = writeWorkingFile(repo, 'logger.ts', 'export const LOG = true;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "chore: ロガー設定を追加"', 'dev-yuka').state;

    repo = writeWorkingFile(repo, 'banner.ts', 'export const BANNER = "Spring Sale";\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: セールバナーを追加"', 'dev-hanako').state;

    return repo;
  },
  getQuickChips: (state) => {
    if (state.bisectState) {
      if (state.bisectState.foundBadHash) {
        return [
          { label: 'git bisect reset', command: 'git bisect reset', executeImmediately: true },
        ];
      }
      if (!state.bisectState.badHash) {
        return [
          { label: 'git bisect bad', command: 'git bisect bad', executeImmediately: true },
          { label: 'git bisect good v1.0.0', command: 'git bisect good v1.0.0', executeImmediately: true },
        ];
      }
      if (state.bisectState.goodHashes.length === 0) {
        return [
          { label: 'git bisect good v1.0.0', command: 'git bisect good v1.0.0', executeImmediately: true },
        ];
      }
      return [
        { label: 'cat tax.ts', command: 'cat tax.ts', executeImmediately: true },
        { label: 'git bisect good', command: 'git bisect good', executeImmediately: true },
        { label: 'git bisect bad', command: 'git bisect bad', executeImmediately: true },
        { label: 'git bisect reset', command: 'git bisect reset', executeImmediately: true },
      ];
    }

    const culprit = state.bisectFoundHashes[0];
    if (culprit) {
      return [
        { label: `git revert ${shortHash(culprit)}`, command: `git revert ${shortHash(culprit)}`, executeImmediately: true },
        { label: 'cat tax.ts', command: 'cat tax.ts', executeImmediately: true },
      ];
    }

    return [
      { label: 'git bisect start', command: 'git bisect start', executeImmediately: true },
      { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
      { label: 'cat tax.ts', command: 'cat tax.ts', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const culpritCommit = Object.values(state.commits).find((c) =>
      c.message.includes('税計算ヘルパーを整理'),
    );
    const foundCulprit = Boolean(
      culpritCommit && state.bisectFoundHashes.includes(culpritCommit.hash),
    );
    const exitedBisect = state.bisectState === null && getCurrentBranch(state) === 'main';
    const headHash = getHeadCommitHash(state);
    const headTree = state.commits[headHash]?.tree ?? {};
    const taxFixed =
      (headTree['tax.ts'] ?? '').includes('* 1.1') && !(headTree['tax.ts'] ?? '').includes('* 0.1');
    const st = getWorkingTreeStatus(state);

    const items: StageCheckItem[] = [
      { id: 'bisect-find', label: 'git bisect でバグ混入コミットを特定する（is the first bad commit）', done: foundCulprit },
      { id: 'bisect-reset', label: 'git bisect reset で main ブランチへ戻る', done: foundCulprit && exitedBisect },
      { id: 'fix-tax', label: 'git revert <原因SHA> 等で tax.ts を * 1.1 へ復旧する', done: foundCulprit && exitedBisect && taxFixed && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_8_STAGES: StageDefinition[] = [
  STAGE_8_1,
  STAGE_8_2,
  STAGE_8_3,
  STAGE_8_4,
];
