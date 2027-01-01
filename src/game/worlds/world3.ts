import {
  addPullRequestReview,
  createInitialRepo,
  createPullRequest,
  executeCommand,
  getCurrentBranch,
  mergePullRequest,
  writeWorkingFile,
} from '../../git/index.ts';
import type { StageCheckItem, StageDefinition, WorldDefinition } from '../stageTypes.ts';

export const WORLD_3: WorldDefinition = {
  id: 3,
  title: 'World 3: 開発者ロール（PR送信・修正往復）',
  subtitle: 'リモートPush・PR作成・差し戻し往復・.gitignore除外・git stash退避',
  role: 'developer',
  stageIds: ['3-1', '3-2', '3-3', '3-4'],
};

const STAGE_3_1: StageDefinition = {
  id: '3-1',
  code: '3-1',
  worldId: 3,
  stepInWorld: 1,
  number: 9,
  difficulty: 1,
  title: '初PushとPull Request作成',
  subtitle: '開発者ロールとしてブランチをPushし、最初のPRをマージしてもらおう',
  role: 'developer',
  xpReward: 160,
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
  number: 10,
  difficulty: 2,
  title: 'レビュー差し戻しと追加Push往復',
  subtitle: '管理者Botからの「v1を追加して」の差し戻しに対応し、再Pushでマージを勝ち取ろう',
  role: 'developer',
  xpReward: 190,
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
      runtime: { ...runtime, rejectedAtHash: headHash },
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
    if (runtime.rejectedAtHash && pushedHash === runtime.rejectedAtHash) return null;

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
  number: 11,
  difficulty: 2,
  title: '.gitignore 登録とログ混入PRの修正',
  subtitle: 'PRに混入した debug.log を git rm で削除し、.gitignore に *.log を追記して再Pushしよう',
  role: 'developer',
  xpReward: 210,
  repoName: 'logger-app',
  defaultTab: 'code',
  commandsLearned: ['.gitignore', 'git rm', 'git push'],
  story:
    'PR #1（`feature/add-logger`）に開発中のログファイル `debug.log` が混入したまま提出されており、管理者Botから差し戻されました！① `git switch feature/add-logger` でブランチへ移動 → ② `git rm debug.log` で追跡から削除 → ③ Code タブで `.gitignore` に `*.log` を追記・保存してコミット＆`git push` しましょう！',
  clearSummary:
    '誤ってコミットした生成物・ログを `git rm` で取り除き、二度と混入しないよう `.gitignore` を整備する実務テクニックを習得しました！',
  hints: [
    'ステップ1: すでに `feature/add-logger` ブランチにいます。まず `git rm debug.log` で不要なログファイルを削除します。',
    'ステップ2: Code タブで `.gitignore` を開き、`*.log` を追記して「保存」します。',
    'ステップ3: `git add .gitignore` → `git commit -m "chore: debug.logを削除し.gitignoreへ*.logを追加"` → `git push` を実行すると管理者Botが承認＆自動マージします！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'logger-app',
      initialMessage: 'chore: ロガーアプリ初期版',
      files: {
        '.gitignore': 'node_modules/\ndist/\n',
        'logger.ts': 'export function info(msg: string) {\n  return `[INFO] ${msg}`;\n}\n',
      },
    });
    repo = executeCommand(repo, 'git switch -c feature/add-logger').state;
    repo = writeWorkingFile(
      repo,
      'logger.ts',
      'export function info(msg: string) {\n  return `[INFO] ${msg}`;\n}\nexport function warn(msg: string) {\n  return `[WARN] ${msg}`;\n}\n',
    );
    repo = writeWorkingFile(repo, 'debug.log', '2027-01-01 DEBUG local trace dump...\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: warnロガーを追加"').state;
    repo = executeCommand(repo, 'git push -u origin feature/add-logger').state;

    const pr = createPullRequest(repo, {
      title: 'feat: warnロガーを追加',
      description: 'logger.ts に warn 関数を追加しました。レビューお願いします！',
      baseBranch: 'main',
      headBranch: 'feature/add-logger',
      author: 'you',
    });
    if (pr.ok) {
      repo = pr.state;
      const rev = addPullRequestReview(repo, pr.pr.number, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'changes_requested',
        body: '実装自体は良いのですが、ローカルの **`debug.log`** がコミットに含まれています！\n`git rm debug.log` で削除し、再発防止のため `.gitignore` に **`*.log`** を追記して追加コミット＆再Pushをお願いします！',
      });
      if (rev.ok) repo = rev.state;
    }
    return repo;
  },
  getQuickChips: (state) => {
    const hasLog = state.workingDir['debug.log'] !== undefined;
    if (hasLog) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git rm debug.log', command: 'git rm debug.log', executeImmediately: true },
      ];
    }
    return [
      { label: 'git add .gitignore', command: 'git add .gitignore', executeImmediately: true },
      { label: 'git commit -m "chore: debug.log削除と.gitignore更新"', command: 'git commit -m "chore: debug.log削除と.gitignore更新"', executeImmediately: false },
      { label: 'git push', command: 'git push', executeImmediately: true },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action !== 'push' || result.exitCode !== 0 || result.meta?.branch !== 'feature/add-logger') {
      return null;
    }
    const pr = state.remote.pullRequests.find(
      (p) => p.status === 'open' && p.headBranch === 'feature/add-logger',
    );
    if (!pr) return null;
    const headHash = state.remote.branches['feature/add-logger'];
    const tree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};
    const removedLog = tree['debug.log'] === undefined;
    const hasIgnoreRule = (tree['.gitignore'] ?? '').includes('*.log');

    if (!removedLog || !hasIgnoreRule) {
      const msg = !removedLog
        ? 'まだ `debug.log` がブランチに残っています。`git rm debug.log` で削除して再Pushしてください。'
        : '`.gitignore` に `*.log` の記述が見つかりませんでした。追記して再コミット＆再Pushをお願いします！';
      const comment = addPullRequestReview(state, pr.number, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        body: msg,
      });
      if (!comment.ok) return null;
      return {
        state: comment.state,
        runtime,
        notifications: [{ title: '管理者Botからの再確認', body: msg, tone: 'warning' }],
      };
    }

    const approve = addPullRequestReview(state, pr.number, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! `debug.log` の削除と `.gitignore` への `*.log` 追加を確認しました。自動マージします！',
    });
    if (!approve.ok) return null;
    const merged = mergePullRequest(approve.state, pr.number, 'reviewer-bot', '管理者Bot');
    if (!merged.ok) return null;
    return {
      state: merged.state,
      runtime,
      notifications: [
        { title: '管理者BotがPR #1 を自動マージしました！', body: '.gitignore 設定とログ削除が確認されました。', tone: 'success' },
      ],
      terminalLines: [
        { text: '🤖 [reviewer-bot] LGTM! PR #1 を承認し origin/main へ自動マージしました！', tone: 'success' },
      ],
      switchTab: 'pulls',
      focusPrNumber: pr.number,
    };
  },
  evaluate: (state) => {
    const remoteMainHash = state.remote.branches['main'];
    const mainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const prMerged = state.remote.pullRequests.some((p) => p.status === 'merged');
    const localRemoved = state.workingDir['debug.log'] === undefined;
    const localHasIgnore = (state.workingDir['.gitignore'] ?? '').includes('*.log');

    const items: StageCheckItem[] = [
      { id: 'rm-log', label: 'git rm debug.log でログファイルを削除する', done: localRemoved },
      { id: 'gitignore', label: '.gitignore に *.log を追記して保存する', done: localHasIgnore },
      { id: 'merged', label: 'コミット＆再Pushし、管理者Botによる自動マージを完了する', done: prMerged && mainTree['debug.log'] === undefined && (mainTree['.gitignore'] ?? '').includes('*.log') },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_3_4: StageDefinition = {
  id: '3-4',
  code: '3-4',
  worldId: 3,
  stepInWorld: 4,
  number: 12,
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
    'ステップ1: `git stash` を実行して、`memo.md` の作業中変更を一時退避します。',
    'ステップ2: `git switch feature/ui-badge` → Code タブで `badge.ts` の `"BETA"` を `"STABLE"` に変更・保存 → `git add .` → `git commit -m "fix: STABLEに変更"` → `git push`（管理者Botが自動マージします！）。',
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
      return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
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
        notifications: [{ title: '管理者Botからの確認', body: 'badge.ts に "STABLE" を設定して再Pushしてください。', tone: 'warning' }],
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
        { title: 'PR #1 が自動マージされました！', body: '`git switch main` → `git stash pop` でメモを復元しましょう！', tone: 'success' },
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

export const WORLD_3_STAGES: StageDefinition[] = [
  STAGE_3_1,
  STAGE_3_2,
  STAGE_3_3,
  STAGE_3_4,
];
