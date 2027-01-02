import {
  createInitialRepo,
  deleteWorkingFile,
  executeCommand,
  getCurrentBranch,
  getHeadCommitHash,
  getWorkingTreeStatus,
  shortHash,
  writeWorkingFile,
} from '../../git/index.ts';
import {
  treeHasNoConflictMarkers,
  type StageCheckItem,
  type StageDefinition,
  type WorldDefinition,
} from '../stageTypes.ts';

export const WORLD_11: WorldDefinition = {
  id: 11,
  title: 'World 11: インシデント対応と人為的ミス復旧',
  subtitle: '誤削除ファイル救出・main誤コミット退避・削除ブランチ復活・P0本番障害総合指揮',
  role: 'collaborator',
  stageIds: ['11-1', '11-2', '11-3', '11-4'],
};

const STAGE_11_1: StageDefinition = {
  id: '11-1',
  code: '11-1',
  worldId: 11,
  stepInWorld: 1,
  number: 41,
  difficulty: 1,
  title: '誤削除ファイルからの緊急復旧（restore --source）',
  subtitle: '作業ツリーの削除と過去コミットで消えたファイルを両方復元して記録しよう',
  role: 'solo',
  xpReward: 340,
  repoName: 'restore-rescue',
  defaultTab: 'code',
  commandsLearned: ['git restore', 'git restore --source=HEAD~1', 'git commit'],
  story:
    '新ワールド **World 11（インシデント対応・人為的ミス復旧）**！深夜作業で 2 種類の誤削除が同時に起きました！\n① 作業ツリーから未コミットで消えた **`config/production.json`** → **`git restore config/production.json`** で即復元\n② 直前のコミットで誤って削除コミットされた **`src/billing.ts`** → **`git restore --source=HEAD~1 src/billing.ts`**（または `git checkout HEAD~1 -- src/billing.ts`）で 1 つ前のコミットから救出！\n最後に `git add .` → `git commit -m "fix: 誤削除した重要ファイルを復旧"` で記録しましょう。',
  clearSummary:
    'Git に一度コミットされたファイルは削除しても履歴からいつでも取り出せます！未コミット削除とコミット済み削除の復元手順を完璧に習得しました。',
  hints: [
    'ステップ1: `git status` で `config/production.json` が未ステージ削除されていることを確認し、`git restore config/production.json` で復元します。',
    'ステップ2: `git log --stat -n 2` で直前コミットを確認し、`git restore --source=HEAD~1 src/billing.ts` で削除前の版を復元します。',
    'ステップ3: `git add .` → `git commit -m "fix: 誤削除した重要ファイルを復旧"` を実行すればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'restore-rescue',
      initialMessage: 'chore: 課金・本番設定ファイルを追加',
      files: {
        'config/production.json': '{\n  "region": "ap-northeast-1",\n  "mode": "production"\n}\n',
        'src/billing.ts': 'export function calcFee(amount: number): number {\n  return Math.round(amount * 0.03);\n}\n',
        'README.md': '# Restore Rescue\n\n誤削除された 2 つの重要ファイルを復旧しましょう。\n',
      },
    });
    repo = executeCommand(repo, 'git rm src/billing.ts').state;
    repo = executeCommand(repo, 'git commit -m "chore: 不要ファイル整理（誤ってbilling.tsを削除）"').state;
    // さらに作業ツリー上で config/production.json を誤削除
    repo = deleteWorkingFile(repo, 'config/production.json');
    return repo;
  },
  getQuickChips: (state) => {
    if (!state.workingDir['config/production.json']) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git restore config/production.json', command: 'git restore config/production.json', executeImmediately: true },
      ];
    }
    if (!state.workingDir['src/billing.ts']) {
      return [
        { label: 'git restore --source=HEAD~1 src/billing.ts', command: 'git restore --source=HEAD~1 src/billing.ts', executeImmediately: true },
        { label: 'git log --stat -n 2', command: 'git log --stat -n 2', executeImmediately: true },
      ];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "fix: 誤削除した重要ファイルを復旧"', command: 'git commit -m "fix: 誤削除した重要ファイルを復旧"', executeImmediately: false },
    ];
  },
  evaluate: (state) => {
    const prodRestored = (state.workingDir['config/production.json'] ?? '').includes('"production"');
    const billingRestored = (state.workingDir['src/billing.ts'] ?? '').includes('calcFee');
    const headHash = getHeadCommitHash(state);
    const headTree = state.commits[headHash]?.tree ?? {};
    const committedClean =
      (headTree['src/billing.ts'] ?? '').includes('calcFee') &&
      (headTree['config/production.json'] ?? '').includes('"production"') &&
      getWorkingTreeStatus(state).isClean;

    const items: StageCheckItem[] = [
      { id: 'restore-wt', label: 'git restore config/production.json で作業ツリー削除を復元', done: prodRestored },
      { id: 'restore-src', label: 'git restore --source=HEAD~1 src/billing.ts で過去コミットから救出', done: billingRestored },
      { id: 'commit', label: '復元した重要ファイルを git add / commit で記録する', done: committedClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_11_2: StageDefinition = {
  id: '11-2',
  code: '11-2',
  worldId: 11,
  stepInWorld: 2,
  number: 42,
  difficulty: 2,
  title: 'main へ誤って直接コミットしたミスの安全な退避',
  subtitle: '消さずに新ブランチへ退避し、main だけを origin/main へ戻そう',
  role: 'solo',
  xpReward: 350,
  repoName: 'wrong-branch-rescue',
  defaultTab: 'commits',
  commandsLearned: ['git switch -c', 'git reset --hard origin/main'],
  story:
    'よくあるヒヤリハット！ブランチを切り忘れて **`main` に直接 2 コミット（`src/feature.ts`）** を積んでしまいました（幸いまだ Push 前です）。① **`git switch -c feature/save-work`** で現在のコミット群をそのまま新ブランチへ退避 → ② **`git switch main`** → ③ **`git reset --hard origin/main`** で `main` だけを安全なリモート位置へ戻しましょう！',
  clearSummary:
    '「間違えて `main` にコミットしても慌てて `reset` しない」のが鉄則！先に新ブランチを作って退避してから `main` を戻せば作業は 1 行も失われません。',
  hints: [
    'ステップ1: まだ `main` のまま **`git switch -c feature/save-work`** を実行すると、2 コミットが `feature/save-work` に安全に保存されます。',
    'ステップ2: **`git switch main`** で `main` へ戻ります。',
    'ステップ3: **`git reset --hard origin/main`** を実行して `main` をリモート位置へ戻せば、作業を残しつつクリーンに復旧してクリア！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'wrong-branch-rescue',
      initialMessage: 'chore: プロジェクト初期状態',
      files: {
        'src/app.ts': 'export const APP = "Portal";\n',
      },
    });
    repo = writeWorkingFile(repo, 'src/feature.ts', 'export const DRAFT = true;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: 新機能の土台を追加（誤ってmain）"').state;

    repo = writeWorkingFile(repo, 'src/feature.ts', 'export const DRAFT = false;\nexport const FEATURE_READY = true;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: 新機能を完成（誤ってmain）"').state;
    return repo;
  },
  getQuickChips: (state) => {
    const current = getCurrentBranch(state) ?? 'main';
    const hasSaveBranch = Object.keys(state.branches).some((b) => b !== 'main');
    if (!hasSaveBranch) {
      return [
        { label: 'git switch -c feature/save-work', command: 'git switch -c feature/save-work', executeImmediately: true },
        { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
      ];
    }
    if (current !== 'main') {
      return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
    }
    return [
      { label: 'git reset --hard origin/main', command: 'git reset --hard origin/main', executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const remoteMain = state.remote.branches['main'];
    const mainClean = state.branches['main'] === remoteMain;
    const savedBranchName = Object.keys(state.branches).find((b) => {
      if (b === 'main') return false;
      const hash = state.branches[b];
      const tree = hash ? state.commits[hash]?.tree ?? {} : {};
      return (tree['src/feature.ts'] ?? '').includes('FEATURE_READY = true');
    });

    const items: StageCheckItem[] = [
      { id: 'save-branch', label: '誤コミットを新ブランチ（例: feature/save-work）へ退避する', done: Boolean(savedBranchName) },
      { id: 'reset-main', label: 'main ブランチを git reset --hard origin/main で戻す', done: mainClean && Boolean(savedBranchName) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_11_3: StageDefinition = {
  id: '11-3',
  code: '11-3',
  worldId: 11,
  stepInWorld: 3,
  number: 43,
  difficulty: 2,
  title: 'branch -D 誤削除ブランチ復活と障害ロールバック',
  subtitle: 'reflog から消えたブランチを復活させ、本番障害コミットを revert で止血しよう',
  role: 'collaborator',
  xpReward: 380,
  repoName: 'double-incident',
  defaultTab: 'commits',
  commandsLearned: ['git reflog', 'git switch -c <name> <SHA>', 'git revert HEAD'],
  story:
    'ダブルインシデント発生！① 決済実装のブランチ `feature/payment-v2`（`src/paymentV2.ts`）が誤って **`git branch -D`** で消されました（でも **`git reflog`** に SHA が残っています！） ② さらに `main` には `MAX_CONNECTIONS = 0` に壊した障害コミットが Push 済み！\nまず **`git reflog`** で `payment-v2` の SHA を見つけ **`git switch -c rescue/payment-v2 <SHA>`** でブランチを復活 → **`git switch main`** → **`git revert HEAD`** → **`git push origin main`** で本番障害を止血しましょう！',
  clearSummary:
    '`git branch -D` でブランチラベルを消してもコミット自体はすぐ消えません！`reflog` ＋ `switch -c <新名> <SHA>` の救出技と、`revert` 止血の両方をマスターしました。',
  hints: [
    'ステップ1: `git reflog` を実行し、`paymentV2`（`feat: 決済v2モジュール実装`）の 7 桁 SHA を確認します。',
    'ステップ2: `git switch -c rescue/payment-v2 <見つけたSHA>` を実行して消えたブランチを復活させます。',
    'ステップ3: `git switch main` → `git revert HEAD` → `git push origin main` で `MAX_CONNECTIONS` を `50` へ止血復旧すればクリア！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'double-incident',
      initialMessage: 'chore: 安定版サーバー設定',
      files: {
        'src/db.ts': 'export const MAX_CONNECTIONS = 50;\n',
        'README.md': '# Double Incident\n\n消えたブランチの救出と main 障害止血の両方を実施しましょう。\n',
      },
    });
    // feature/payment-v2 を作成→コミット→main切替→branch -D 誤削除（reflogにハッシュが残る）
    repo = executeCommand(repo, 'git switch -c feature/payment-v2').state;
    repo = writeWorkingFile(repo, 'src/paymentV2.ts', 'export const PAYMENT_ENGINE = "v2-stripe";\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: 決済v2モジュール実装"').state;
    repo = executeCommand(repo, 'git switch main').state;
    repo = executeCommand(repo, 'git branch -D feature/payment-v2').state;

    // main 上で本番障害コミットを Push 済み
    repo = writeWorkingFile(repo, 'src/db.ts', 'export const MAX_CONNECTIONS = 0; // 障害: 全接続拒否！\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "perf: コネクション設定変更（誤って0）"').state;
    repo = executeCommand(repo, 'git push origin main').state;
    return repo;
  },
  getQuickChips: (state, runtime) => {
    const paymentCommit = Object.values(state.commits).find((c) =>
      c.message.includes('決済v2モジュール実装'),
    );
    const rescued = Object.keys(state.branches).some((b) => {
      if (b === 'main') return false;
      const hash = state.branches[b];
      return Boolean(hash && (state.commits[hash]?.tree['src/paymentV2.ts'] ?? '').includes('v2-stripe'));
    });

    if (!runtime.inspectedHistory && !rescued) {
      return [
        { label: 'git reflog', command: 'git reflog', executeImmediately: true },
        { label: 'cat src/db.ts', command: 'cat src/db.ts', executeImmediately: true },
      ];
    }
    if (!rescued && paymentCommit) {
      return [
        {
          label: `git switch -c rescue/payment-v2 ${shortHash(paymentCommit.hash)}`,
          command: `git switch -c rescue/payment-v2 ${shortHash(paymentCommit.hash)}`,
          executeImmediately: true,
        },
        { label: 'git reflog', command: 'git reflog', executeImmediately: true },
      ];
    }
    if (getCurrentBranch(state) !== 'main') {
      return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
    }
    return [
      { label: 'git revert HEAD', command: 'git revert HEAD', executeImmediately: true },
      { label: 'git push origin main', command: 'git push origin main', executeImmediately: true },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action === 'reflog') {
      return { state, runtime: { ...runtime, inspectedHistory: true }, notifications: [] };
    }
    return null;
  },
  evaluate: (state, runtime) => {
    const rescuedBranch = Object.keys(state.branches).some((b) => {
      if (b === 'main') return false;
      const hash = state.branches[b];
      return Boolean(hash && (state.commits[hash]?.tree['src/paymentV2.ts'] ?? '').includes('v2-stripe'));
    });
    const remoteMainHash = state.remote.branches['main'];
    const remoteDb = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree['src/db.ts'] ?? '' : '';
    const incidentStopped =
      remoteDb.includes('MAX_CONNECTIONS = 50') && !remoteDb.includes('MAX_CONNECTIONS = 0');

    const items: StageCheckItem[] = [
      { id: 'reflog', label: 'git reflog で消えたブランチ先端コミットを確認する', done: Boolean(runtime.inspectedHistory) || rescuedBranch },
      { id: 'rescue', label: 'git switch -c rescue/payment-v2 <SHA> でブランチを復活させる', done: rescuedBranch },
      { id: 'revert', label: 'main で git revert HEAD → git push origin main で障害止血', done: incidentStopped },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_11_4: StageDefinition = {
  id: '11-4',
  code: '11-4',
  worldId: 11,
  stepInWorld: 4,
  number: 44,
  difficulty: 3,
  isBoss: true,
  title: '真の最終決戦：P0 本番障害インシデント総合指揮',
  subtitle: 'Issue起票・bisect特定・誤削除復元・Hotfix PR自動クローズ・v5.0.0出荷を完遂せよ！',
  role: 'collaborator',
  xpReward: 600,
  repoName: 'gitrole-p0-command',
  defaultTab: 'issues',
  commandsLearned: ['Issue起票', 'git bisect', 'git restore --source', 'git tag v5.0.0'],
  story:
    '全11ワールド・44ステージの**グランドフィナーレ（P0 本番障害）**！`v4.0.0` 以降に ① `src/checkout.ts` の決済手数料が `0.03` から **`3.0`（300%課金！）** に壊れたコミット ② **`config/limits.ts`** が誤削除されたコミット が紛れ込みました！\n1. **`Issues` タブで `incident` ラベル付きの P0 障害 Issue を起票**\n2. **`git bisect`**（`start` → `bad` → `good v4.0.0` → 確認 → `reset`）で 300% 課金バグの混入コミットを特定\n3. **`git switch -c hotfix/p0-recovery`** を切り、**`git restore --source=v4.0.0 config/limits.ts`** で誤削除ファイルを復元しつつ `src/checkout.ts` の手数料を `0.03` に修正コミット＆Push\n4. **`Closes #1`** 付き PR を作成してマージ（Issue 自動クローズ）\n5. `main` 最新同期 → **`git tag v5.0.0`** → **`git push origin v5.0.0`** で完全復旧＆出荷せよ！',
  clearSummary:
    'おめでとうございます！！障害 Issue 起票から `bisect` 原因特定、`restore --source` 誤削除復元、`Closes #1` PR 自動クローズ、`v5.0.0` リリース出荷まで、全11ワールド・44ステージを完全制覇しました！あなたは真のインシデント指揮官です！',
  hints: [
    'ステップ1: `Issues` タブで「New issue」→ `incident` ラベルを付けて P0 障害 Issue #1 を起票します。',
    'ステップ2: `git bisect start` → `git bisect bad` → `git bisect good v4.0.0` → 各コミットで `cat src/checkout.ts`（`0.03` なら good、`3.0` なら bad）→ `git bisect reset`。',
    'ステップ3: `git switch -c hotfix/p0-recovery` → `git restore --source=v4.0.0 config/limits.ts` → `Code` タブで `src/checkout.ts` を `0.03` に修正保存 → `git add .` → `git commit -m "fix: P0決済障害とlimits.tsを復旧"` → `git push -u origin hotfix/p0-recovery` → `Closes #1` 付き PR 作成＆マージ → `main` で `git pull origin main` → `git tag v5.0.0` → `git push origin v5.0.0`！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'gitrole-p0-command',
      initialMessage: 'release: v4.0.0 安定版決済システム',
      author: 'release-bot',
      files: {
        'src/checkout.ts': 'export const FEE_RATE = 0.03;\nexport const VERSION = "4.0.0";\n',
        'config/limits.ts': 'export const MAX_ORDER_YEN = 500000;\n',
        'README.md': '# GitRole P0 Incident Command\n\nP0 障害の起票・調査・復元・出荷までを完遂しましょう。\n',
      },
    });
    repo = executeCommand(repo, 'git tag v4.0.0').state;

    repo = writeWorkingFile(repo, 'README.md', '# GitRole P0 Incident Command\n\n- 監視ダッシュボード手順追記\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "docs: 運用手順を追記"', 'dev-hanako').state;

    // 誤って config/limits.ts を削除
    repo = executeCommand(repo, 'git rm config/limits.ts').state;
    repo = executeCommand(repo, 'git commit -m "chore: 古い設定ファイルを整理（誤削除）"', 'dev-yuka').state;

    // 300% 課金バグ混入
    repo = writeWorkingFile(repo, 'src/checkout.ts', 'export const FEE_RATE = 3.0; // P0障害: 300%課金バグ！\nexport const VERSION = "4.0.0";\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "refactor: 手数料定数を調整"', 'dev-taro').state;

    repo = writeWorkingFile(repo, 'src/banner.ts', 'export const BANNER = "Welcome";\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: ウェルカムバナー追加"', 'dev-hanako').state;

    repo = executeCommand(repo, 'git push origin main').state;
    repo = executeCommand(repo, 'git push origin v4.0.0').state;
    return repo;
  },
  getQuickChips: (state) => {
    if (state.bisectState) {
      if (state.bisectState.foundBadHash) {
        return [{ label: 'git bisect reset', command: 'git bisect reset', executeImmediately: true }];
      }
      if (!state.bisectState.badHash) {
        return [{ label: 'git bisect bad', command: 'git bisect bad', executeImmediately: true }];
      }
      if (state.bisectState.goodHashes.length === 0) {
        return [{ label: 'git bisect good v4.0.0', command: 'git bisect good v4.0.0', executeImmediately: true }];
      }
      return [
        { label: 'cat src/checkout.ts', command: 'cat src/checkout.ts', executeImmediately: true },
        { label: 'git bisect good', command: 'git bisect good', executeImmediately: true },
        { label: 'git bisect bad', command: 'git bisect bad', executeImmediately: true },
      ];
    }
    const prMerged = state.remote.pullRequests.some((p) => p.status === 'merged');
    const current = getCurrentBranch(state) ?? 'main';
    if (prMerged) {
      if (current !== 'main') return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
      if (state.branches['main'] !== state.remote.branches['main']) {
        return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
      }
      if (!state.tags['v5.0.0']) return [{ label: 'git tag v5.0.0', command: 'git tag v5.0.0', executeImmediately: true }];
      return [{ label: 'git push origin v5.0.0', command: 'git push origin v5.0.0', executeImmediately: true }];
    }
    if (state.bisectFoundHashes.length === 0) {
      return [
        { label: 'git bisect start', command: 'git bisect start', executeImmediately: true },
        { label: 'cat src/checkout.ts', command: 'cat src/checkout.ts', executeImmediately: true },
      ];
    }
    if (current === 'main') {
      return [{ label: 'git switch -c hotfix/p0-recovery', command: 'git switch -c hotfix/p0-recovery', executeImmediately: true }];
    }
    if (!state.workingDir['config/limits.ts']) {
      return [{ label: 'git restore --source=v4.0.0 config/limits.ts', command: 'git restore --source=v4.0.0 config/limits.ts', executeImmediately: true }];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "fix: P0障害とlimits.tsを復旧"', command: 'git commit -m "fix: P0障害とlimits.tsを復旧"', executeImmediately: false },
      { label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const incidentIssue = state.remote.issues.find((i) => i.labels.includes('incident'));
    const culprit = Object.values(state.commits).find((c) => c.message.includes('手数料定数を調整'));
    const didBisect = Boolean(culprit && state.bisectFoundHashes.includes(culprit.hash) && state.bisectState === null);

    const remoteMainHash = state.remote.branches['main'];
    const mainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const recovered =
      (mainTree['config/limits.ts'] ?? '').includes('MAX_ORDER_YEN') &&
      /FEE_RATE\s*=\s*0\.03/.test(mainTree['src/checkout.ts'] ?? '') &&
      treeHasNoConflictMarkers(mainTree);
    const issueClosedByPr = Boolean(incidentIssue && incidentIssue.status === 'closed' && incidentIssue.closedByPrNumber);
    const taggedV5 = Boolean(state.remote.tags['v5.0.0'] && remoteMainHash && state.remote.tags['v5.0.0'] === remoteMainHash);

    const items: StageCheckItem[] = [
      { id: 'issue', label: 'incident ラベル付き P0 障害 Issue を起票する', done: Boolean(incidentIssue) },
      { id: 'bisect', label: 'git bisect で 300% 課金バグ混入コミットを特定し reset する', done: didBisect },
      { id: 'recover-pr', label: 'limits.ts 復元＋手数料 0.03 修正 PR（Closes #1）をマージ', done: recovered && issueClosedByPr },
      { id: 'tag-v5', label: 'main 同期後 git tag v5.0.0 → git push origin v5.0.0 出荷', done: Boolean(incidentIssue && didBisect && recovered && issueClosedByPr && taggedV5) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_11_STAGES: StageDefinition[] = [
  STAGE_11_1,
  STAGE_11_2,
  STAGE_11_3,
  STAGE_11_4,
];
