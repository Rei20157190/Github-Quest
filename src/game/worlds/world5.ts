import {
  commitDirectlyToRemote,
  createInitialRepo,
  getCurrentBranch,
} from '../../git/index.ts';
import {
  findRootCommitHash,
  treeHasNoConflictMarkers,
  type StageCheckItem,
  type StageDefinition,
  type WorldDefinition,
} from '../stageTypes.ts';

export const WORLD_5: WorldDefinition = {
  id: 5,
  title: 'World 5: 共同開発ロール（同期・競合・出荷）',
  subtitle: 'Push拒否同期・単一＆複数ファイルコンフリクト解消・v2.0.0 リリースタグ出荷',
  role: 'collaborator',
  stageIds: ['5-1', '5-2', '5-3', '5-4'],
};

const STAGE_5_1: StageDefinition = {
  id: '5-1',
  code: '5-1',
  worldId: 5,
  stepInWorld: 1,
  number: 17,
  difficulty: 1,
  title: 'Push拒否（fetch first）と git pull 同期',
  subtitle: 'リモートが先行した状態で git pull によるクリーンな同期を体験しよう',
  role: 'collaborator',
  xpReward: 200,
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
  number: 18,
  difficulty: 2,
  title: 'マージコンフリクト解消とPRマージ',
  subtitle: '同一行の衝突をエディタで解消し、マージコミット→Push→PRマージまで完遂しよう',
  role: 'collaborator',
  xpReward: 250,
  repoName: 'release-portal',
  defaultTab: 'code',
  commandsLearned: ['git pull origin main', 'コンフリクト解消', 'PRマージ'],
  story:
    '本格的なコンフリクト解消！新ブランチを作成して `release.ts` の `RELEASE_NOTE` を編集・コミットしましょう。直後に別メンバーBot（`teammate-ken`）が同じ行を先に `origin/main` へ更新します！`git pull origin main` でコンフリクトを発生させ、エディタでマーカーを解消してコミット＆Push → PR作成＆マージまでやり遂げてください。',
  clearSummary:
    '実務で最も緊張するマージコンフリクトを落ち着いて検出し、マーカー解消→マージコミット→PRマージまで完遂しました！',
  hints: [
    'ステップ1: `git switch -c feature/release-note` → `release.ts` の `RELEASE_NOTE` を書き換えて保存 → `git add .` → `git commit -m "docs: リリースノート更新"`。',
    'ステップ2: `teammate-ken` の更新通知が出たら `git pull origin main` を実行。`release.ts` にコンフリクトが発生します！',
    'ステップ3: Code タブでコンフリクト解消ボタン（または手動編集）でマーカーを消して保存 → `git add release.ts` → `git commit -m "merge: 競合解消"` → `git push -u origin feature/release-note` → Pull requests タブでPR作成＆マージ！',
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
        { label: 'git merge --abort', command: 'git merge --abort', executeImmediately: true },
      ];
    }
    if (state.mergeState && state.mergeState.conflictedFiles.length === 0) {
      return [{ label: 'git commit -m "merge: コンフリクトを解消"', command: 'git commit -m "merge: コンフリクトを解消"', executeImmediately: true }];
    }
    if (current === 'main') {
      return [{ label: 'git switch -c feature/release-note', command: 'git switch -c feature/release-note', executeImmediately: true }];
    }
    if (runtime.teammateBotPushed && state.conflictsEncountered === 0) {
      return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
    }
    if (state.conflictsEncountered > 0) {
      return [{ label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true }];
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
        { text: '💡 "git pull origin main" を実行してください（コンフリクトが発生します）。', tone: 'info' },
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
  number: 19,
  difficulty: 2,
  title: '複数ファイル同時コンフリクトの鎮圧',
  subtitle: 'config.ts と banner.ts の2ファイル同時衝突を落ち着いてすべて解消しよう',
  role: 'collaborator',
  xpReward: 270,
  repoName: 'campaign-site',
  defaultTab: 'code',
  commandsLearned: ['複数ファイル競合', 'git status確認', 'git merge --abort'],
  story:
    '実務では複数ファイルが同時に衝突することも珍しくありません！新ブランチで `config.ts`（`SALE_ACTIVE`）と `banner.ts`（`BANNER_TEXT`）の**両方**を編集してコミットしましょう。直後に別メンバーが `origin/main` で2ファイルとも同時更新します。`git pull origin main` で2件の競合を検出し、両ファイルを綺麗に解消→コミット＆Push→PRマージしてください（やり直したい時は `git merge --abort` も使えます！）。',
  clearSummary:
    '`git status` で未解消ファイル一覧（Unmerged paths）を確認しながら複数ファイルのコンフリクトを漏れなく解消するスキルを習得しました！',
  hints: [
    'ステップ1: `git switch -c feature/winter-sale` → `config.ts` と `banner.ts` の両方を編集・保存 → `git add .` → `git commit -m "feat: 冬セール設定を追加"`。',
    'ステップ2: 通知が出たら `git pull origin main` を実行します。`config.ts` と `banner.ts` の2ファイルが競合します。',
    'ステップ3: Code タブで「競合」バッジが付いている2ファイルをそれぞれ解消して保存 → `git add .` → `git commit -m "merge: 2ファイルの競合を解消"` → `git push -u origin feature/winter-sale` → PR作成＆マージ！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'campaign-site',
      initialMessage: 'chore: キャンペーンサイト初期構成',
      files: {
        'config.ts': 'export const SALE_ACTIVE = false;\nexport const DISCOUNT_RATE = 0;\n',
        'banner.ts': 'export const BANNER_TEXT = "通常営業中";\n',
      },
    }),
  getQuickChips: (state, runtime) => {
    const current = getCurrentBranch(state) ?? 'main';
    if (state.mergeState && state.mergeState.conflictedFiles.length > 0) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git merge --abort', command: 'git merge --abort', executeImmediately: true },
      ];
    }
    if (state.mergeState && state.mergeState.conflictedFiles.length === 0) {
      return [{ label: 'git commit -m "merge: 複数コンフリクトを解消"', command: 'git commit -m "merge: 複数コンフリクトを解消"', executeImmediately: true }];
    }
    if (current === 'main') {
      return [{ label: 'git switch -c feature/winter-sale', command: 'git switch -c feature/winter-sale', executeImmediately: true }];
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
      { label: 'git commit -m "feat: セール設定を更新"', command: 'git commit -m "feat: セール設定を更新"', executeImmediately: false },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (runtime.teammateBotPushed) return null;
    if (result.action !== 'commit' || result.exitCode !== 0) return null;
    const currentBranch = getCurrentBranch(state);
    if (!currentBranch || currentBranch === 'main') return null;

    const remoteMainHash = state.remote.branches['main'];
    const baseTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    // 2ファイル両方を編集コミットしたタイミングで Bot が両方へ競合コミットを積む
    const changedConfig = state.workingDir['config.ts'] !== baseTree['config.ts'];
    const changedBanner = state.workingDir['banner.ts'] !== baseTree['banner.ts'];
    if (!changedConfig || !changedBanner) return null;

    const updated = commitDirectlyToRemote(state, {
      branch: 'main',
      author: 'teammate-ken',
      authorRole: 'チームメンバーBot',
      message: 'feat: 新春キャンペーン用に config.ts と banner.ts を更新',
      patchFiles: {
        'config.ts': 'export const SALE_ACTIVE = true;\nexport const DISCOUNT_RATE = 15; // teammate-ken\n',
        'banner.ts': 'export const BANNER_TEXT = "新春セール15%OFF開催中！（teammate-ken）";\n',
      },
    });

    return {
      state: updated.state,
      runtime: { ...runtime, teammateBotPushed: true },
      notifications: [
        {
          title: '2ファイルが origin/main で先行更新されました！',
          body: 'teammate-ken が config.ts と banner.ts の両方を更新しました。`git pull origin main` を実行しましょう。',
          tone: 'warning',
        },
      ],
      terminalLines: [
        { text: '📢 [チーム通知] teammate-ken が origin/main の config.ts と banner.ts を更新しました！', tone: 'warning' },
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
      (pr) => pr.headBranch !== 'main' && pr.status === 'merged',
    );
    const remoteMainHash = state.remote.branches['main'];
    const remoteMainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};

    const items: StageCheckItem[] = [
      { id: 'both-edit', label: '作業ブランチで config.ts と banner.ts の両方を編集・コミットする', done: Boolean(runtime.teammateBotPushed) },
      { id: 'resolve-both', label: 'git pull origin main で2ファイルの競合をすべて解消・コミットする', done: hasResolved },
      { id: 'pr-merge', label: 'Push → PR作成＆マージを完了する（マーカー残なし）', done: Boolean(hasResolved && mergedPr && treeHasNoConflictMarkers(remoteMainTree)) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_5_4: StageDefinition = {
  id: '5-4',
  code: '5-4',
  worldId: 5,
  stepInWorld: 4,
  number: 20,
  difficulty: 3,
  isBoss: true,
  title: '本番リリースと git tag v2.0.0 出荷',
  subtitle: 'コンフリクト解消→PRマージ→main同期→リリースタグ v2.0.0 を作成＆Pushせよ！',
  role: 'collaborator',
  xpReward: 320,
  repoName: 'gitrole-prod',
  defaultTab: 'code',
  commandsLearned: ['git pull origin main', 'PRマージ', 'git tag v2.0.0', 'git push origin v2.0.0'],
  story:
    'World 5 ボス戦！① 新ブランチで `version.ts` の `VERSION` を `"2.0.0"` に変更・コミット（直後に別メンバーが `origin/main` を更新！）→ ② `git pull origin main` でコンフリクトを解消・コミット＆Push → PR作成＆マージ → ③ `git switch main` → `git pull origin main` で最新本番を取得し、リリースタグ `git tag v2.0.0` を打って `git push origin v2.0.0`（または `--tags`）で出荷完了させましょう！',
  clearSummary:
    'コンフリクト解消・PRマージ・最新同期・リリースタグ公開まで、本番出荷の一連フローを完遂し World 5 を制覇しました！',
  hints: [
    'ステップ1: `git switch -c feature/v2-release` → Code タブで `version.ts` の `"1.9.0"` を `"2.0.0"` に変えて保存 → `git add .` → `git commit -m "chore: v2.0.0へバージョンアップ"`。',
    'ステップ2: 通知が出たら `git pull origin main` → 競合を解消して `"2.0.0"` が残るように保存 → `git add version.ts` → `git commit -m "merge: 競合解消"` → `git push -u origin feature/v2-release` → PR作成＆マージ。',
    'ステップ3: `git switch main` → `git pull origin main` → `git tag v2.0.0` → `git push origin v2.0.0` を実行すればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'gitrole-prod',
      initialMessage: 'chore: v1.9.0 本番環境ベース',
      files: {
        'version.ts':
          'export const APP = "GitRole Quest";\nexport const VERSION = "1.9.0";\nexport const CHANNEL = "stable";\n',
        'README.md':
          '# GitRole Production\n\nv2.0.0 リリースをマージし、git tag v2.0.0 をリモートへ公開しましょう！\n',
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
      return [{ label: 'git commit -m "merge: リリース競合を解消"', command: 'git commit -m "merge: リリース競合を解消"', executeImmediately: true }];
    }
    if (prMerged) {
      if (current !== 'main') return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
      if (state.branches['main'] !== state.remote.branches['main']) {
        return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
      }
      if (!state.tags['v2.0.0']) return [{ label: 'git tag v2.0.0', command: 'git tag v2.0.0', executeImmediately: true }];
      return [
        { label: 'git push origin v2.0.0', command: 'git push origin v2.0.0', executeImmediately: true },
        { label: 'git push --tags', command: 'git push --tags', executeImmediately: true },
      ];
    }
    if (current === 'main') {
      return [{ label: 'git switch -c feature/v2-release', command: 'git switch -c feature/v2-release', executeImmediately: true }];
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
    const nextRemoteLines = baseVer.replace(/\r\n/g, '\n').split('\n');
    const verIdx = nextRemoteLines.findIndex((l) => l.includes('VERSION'));
    if (verIdx !== -1) {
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
        { text: '📢 [チーム通知] teammate-ken が origin/main の version.ts を更新しました！"git pull origin main" で同期しましょう。', tone: 'warning' },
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
      state.remote.tags['v2.0.0'] && remoteMainHash && state.remote.tags['v2.0.0'] === remoteMainHash,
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

export const WORLD_5_STAGES: StageDefinition[] = [
  STAGE_5_1,
  STAGE_5_2,
  STAGE_5_3,
  STAGE_5_4,
];
