import {
  addPullRequestReview,
  commitDirectlyToRemote,
  createInitialRepo,
  createPullRequest,
  executeCommand,
  getCurrentBranch,
  mergePullRequest,
  shortHash,
  writeWorkingFile,
} from '../../git/index.ts';
import {
  treeHasNoConflictMarkers,
  type StageCheckItem,
  type StageDefinition,
  type WorldDefinition,
} from '../stageTypes.ts';

export const WORLD_9: WorldDefinition = {
  id: 9,
  title: 'World 9: エンタープライズ・チーム運用マスター',
  subtitle: 'git grep 横断監査・Squash＆リモートブランチ掃除・SQLi/機密複合検閲・v4.0.0 総合指揮',
  role: 'maintainer',
  stageIds: ['9-1', '9-2', '9-3', '9-4'],
};

const STAGE_9_1: StageDefinition = {
  id: '9-1',
  code: '9-1',
  worldId: 9,
  stepInWorld: 1,
  number: 33,
  difficulty: 2,
  title: 'git grep によるコード横断監査＆一掃PR',
  subtitle: '複数ファイルに散らばった非推奨定数 LEGACY_TOKEN_V0 を git grep で探し出し置換PRを送ろう',
  role: 'developer',
  xpReward: 300,
  repoName: 'token-migration',
  defaultTab: 'code',
  commandsLearned: ['git grep', 'git log --grep', '横断修正PR'],
  story:
    '最終ワールド **World 9（エンタープライズ運用）**！旧仕様の `LEGACY_TOKEN_V0` が廃止予定となり、複数ファイルに残存箇所が散らばっています。① **`git grep LEGACY_TOKEN_V0`** で対象ファイルを漏れなく特定 → ② 新ブランチ（例: `fix/migrate-token-v2`）を切り、見つかった全箇所を `TOKEN_V2` へ書き換えてコミット＆Push → ③ PR を作成すれば管理者Botが全ファイルを検査して自動マージしてくれます！',
  clearSummary:
    '目視ではなく `git grep` でリポジトリ全体を正確に横断検索し、漏れなくマイグレーションPRを提出する現場スキルを体得しました！',
  hints: [
    'ステップ1: `git grep LEGACY_TOKEN_V0` を実行すると、`src/auth.ts` と `src/billing.ts` の2ファイルに該当行が見つかります。',
    'ステップ2: `git switch -c fix/migrate-token-v2` を実行し、Code タブで `src/auth.ts` と `src/billing.ts` の `LEGACY_TOKEN_V0` をすべて `TOKEN_V2` に書き換えて保存します。',
    'ステップ3: `git add .` → `git commit -m "refactor: TOKEN_V2へ移行"` → `git push -u origin fix/migrate-token-v2` → Pull requests タブから PR 作成で自動マージ＆クリア！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'token-migration',
      initialMessage: 'chore: マイクロサービス群の初期構成',
      files: {
        'src/auth.ts':
          'export const AUTH_HEADER = "LEGACY_TOKEN_V0";\nexport function verifyAuth(h: string) {\n  return h === AUTH_HEADER;\n}\n',
        'src/billing.ts':
          'export const BILLING_AUTH = "LEGACY_TOKEN_V0";\nexport function charge() {\n  return BILLING_AUTH;\n}\n',
        'src/notify.ts':
          'export const NOTIFY_TOKEN = "TOKEN_V2";\nexport function sendMail() {\n  return true;\n}\n',
        'src/health.ts':
          'export function healthCheck() {\n  return "OK";\n}\n',
      },
    }),
  getQuickChips: (state, runtime) => {
    const current = getCurrentBranch(state) ?? 'main';
    if (!runtime.inspectedHistory) {
      return [
        { label: 'git grep LEGACY_TOKEN_V0', command: 'git grep LEGACY_TOKEN_V0', executeImmediately: true },
        { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
      ];
    }
    if (current === 'main') {
      return [
        { label: 'git switch -c fix/migrate-token-v2', command: 'git switch -c fix/migrate-token-v2', executeImmediately: true },
        { label: 'git grep LEGACY_TOKEN_V0', command: 'git grep LEGACY_TOKEN_V0', executeImmediately: true },
      ];
    }
    return [
      { label: 'git grep LEGACY_TOKEN_V0', command: 'git grep LEGACY_TOKEN_V0', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "refactor: TOKEN_V2へ移行"', command: 'git commit -m "refactor: TOKEN_V2へ移行"', executeImmediately: false },
      { label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action === 'grep' || result.action === 'log') {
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
      const tree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};
      const stillHasLegacy = Object.values(tree).some((c) => c.includes('LEGACY_TOKEN_V0'));
      const hasV2InBoth =
        (tree['src/auth.ts'] ?? '').includes('TOKEN_V2') &&
        (tree['src/billing.ts'] ?? '').includes('TOKEN_V2');
      if (stillHasLegacy || !hasV2InBoth) return null;

      const approve = addPullRequestReview(state, pr.number, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'approved',
        body: 'LGTM! 再Pushで `LEGACY_TOKEN_V0` の全撤去と `TOKEN_V2` 移行を確認しました。自動マージします！',
      });
      if (!approve.ok) return null;
      const merged = mergePullRequest(approve.state, pr.number, 'reviewer-bot', '管理者Bot');
      if (!merged.ok) return null;
      return {
        state: merged.state,
        runtime,
        notifications: [
          { title: '管理者BotがマイグレーションPRをマージしました！', body: `PR #${pr.number} が main へ反映されました。`, tone: 'success' },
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
    const tree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};
    const stillHasLegacy = Object.values(tree).some((c) => c.includes('LEGACY_TOKEN_V0'));
    const hasV2InBoth =
      (tree['src/auth.ts'] ?? '').includes('TOKEN_V2') &&
      (tree['src/billing.ts'] ?? '').includes('TOKEN_V2');

    if (stillHasLegacy || !hasV2InBoth) {
      const rej = addPullRequestReview(state, prNumber, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'changes_requested',
        body: 'まだ `LEGACY_TOKEN_V0` が残っているか、`src/auth.ts` と `src/billing.ts` 両方の `TOKEN_V2` 移行が完了していません。`git grep LEGACY_TOKEN_V0` で確認して再Pushをお願いします！',
      });
      if (!rej.ok) return null;
      return {
        state: rej.state,
        runtime,
        notifications: [{ title: '管理者Botから差し戻し', body: 'LEGACY_TOKEN_V0 の残存箇所をすべて TOKEN_V2 へ置換して再Pushしてください。', tone: 'warning' }],
        focusPrNumber: prNumber,
      };
    }

    const approve = addPullRequestReview(state, prNumber, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! `src/auth.ts` と `src/billing.ts` の両方から `LEGACY_TOKEN_V0` が一掃され `TOKEN_V2` へ移行されているのを確認しました。自動マージします！',
    });
    if (!approve.ok) return null;
    const merged = mergePullRequest(approve.state, prNumber, 'reviewer-bot', '管理者Bot');
    if (!merged.ok) return null;

    return {
      state: merged.state,
      runtime,
      notifications: [
        { title: '管理者BotがPRを承認＆マージしました！', body: 'すべての非推奨定数が安全に移行されました。', tone: 'success' },
      ],
      focusPrNumber: prNumber,
    };
  },
  evaluate: (state, runtime) => {
    const remoteMainHash = state.remote.branches['main'];
    const mainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const noLegacyOnMain = !Object.values(mainTree).some((c) => c.includes('LEGACY_TOKEN_V0'));
    const migratedOnMain =
      (mainTree['src/auth.ts'] ?? '').includes('TOKEN_V2') &&
      (mainTree['src/billing.ts'] ?? '').includes('TOKEN_V2');
    const mergedPr = state.remote.pullRequests.some((p) => p.status === 'merged');

    const items: StageCheckItem[] = [
      { id: 'grep', label: 'git grep LEGACY_TOKEN_V0 で残存箇所を横断検索する', done: Boolean(runtime.inspectedHistory) || mergedPr },
      { id: 'migrate', label: 'auth.ts と billing.ts の両方を TOKEN_V2 に修正して PR マージする', done: mergedPr && noLegacyOnMain && migratedOnMain },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_9_2: StageDefinition = {
  id: '9-2',
  code: '9-2',
  worldId: 9,
  stepInWorld: 2,
  number: 34,
  difficulty: 2,
  title: 'Squashマージ戦略とリモートブランチ掃除',
  subtitle: '細かい4コミットのPRを Squash and merge で1件に統合し、マージ済みリモートブランチを削除しよう',
  role: 'maintainer',
  xpReward: 320,
  repoName: 'design-system',
  defaultTab: 'pulls',
  commandsLearned: ['Squash and merge', 'git push origin --delete'],
  story:
    '管理者ロールの洗練運用！開発者から届いた PR #1（`feature/dark-button`）は実装自体は安全ですが、「wip」「typo」「padding修正」「仕上げ」と細かい4コミットが連なっています。① Pull requests タブでマージ方式を **`Squash and merge`** に切り替えてマージし、`main` を綺麗な1コミットに保つ → ② マージ後に不要となったリモートブランチを **`git push origin --delete feature/dark-button`** で掃除しましょう！',
  clearSummary:
    'PR単位でコミットを綺麗にまとめる `Squash and merge` 戦略と、`git push origin --delete` によるリモートブランチの衛生管理を習得しました！',
  hints: [
    'ステップ1: Pull requests タブで PR #1 を開き、`Files changed` で安全を確認します。',
    'ステップ2: `Conversation` タブ下部のマージ方式ドロップダウンを「**Squash and merge**」へ変更し、緑色の「Squash and merge」ボタンを押します。',
    'ステップ3: ターミナルで `git push origin --delete feature/dark-button` を実行してリモートブランチを掃除すればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'design-system',
      initialMessage: 'chore: デザインシステム基盤',
      files: {
        'button.css': '.btn { padding: 6px 12px; }\n',
      },
    });
    repo = commitDirectlyToRemote(repo, {
      branch: 'feature/dark-button',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'wip: ダークボタン着手',
      patchFiles: { 'button.css': '.btn { padding: 6px 12px; background: #21262d; }\n' },
    }).state;
    repo = commitDirectlyToRemote(repo, {
      branch: 'feature/dark-button',
      author: 'dev-hanako',
      message: 'fix: typo修正',
      patchFiles: { 'button.css': '.btn { padding: 6px 12px; background: #21262d; color: #e6edf3; }\n' },
    }).state;
    repo = commitDirectlyToRemote(repo, {
      branch: 'feature/dark-button',
      author: 'dev-hanako',
      message: 'style: padding微調整',
      patchFiles: { 'button.css': '.btn { padding: 8px 16px; background: #21262d; color: #e6edf3; }\n' },
    }).state;
    repo = commitDirectlyToRemote(repo, {
      branch: 'feature/dark-button',
      author: 'dev-hanako',
      message: 'style: ボーダー追加して完成',
      patchFiles: {
        'button.css':
          '.btn {\n  padding: 8px 16px;\n  background: #21262d;\n  color: #e6edf3;\n  border: 1px solid #30363d;\n}\n',
      },
    }).state;

    const pr = createPullRequest(repo, {
      title: 'style: ダークテーマ対応ボタンスタイルを追加',
      description: '細かい調整コミットが4件になってしまいました。Squash and merge で1つにまとめていただけると助かります！',
      baseBranch: 'main',
      headBranch: 'feature/dark-button',
      author: 'dev-hanako',
    });
    if (pr.ok) repo = pr.state;
    return repo;
  },
  getQuickChips: (state) => {
    const merged = state.remote.pullRequests.some((p) => p.status === 'merged');
    if (merged) {
      return [
        { label: 'git push origin --delete feature/dark-button', command: 'git push origin --delete feature/dark-button', executeImmediately: true },
        { label: 'git branch -a', command: 'git branch -a', executeImmediately: true },
      ];
    }
    return [
      { label: 'git fetch', command: 'git fetch', executeImmediately: true },
      { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
    ];
  },
  beforeMergeGuard: (_state, prNumber, strategy) => {
    if (prNumber === 1 && strategy !== 'squash') {
      return {
        allowed: false,
        reason:
          '💡 このPRには細かい4件のWIPコミットが含まれています。マージボタン横のドロップダウンから「Squash and merge」を選んで1コミットにまとめて統合してください！',
      };
    }
    return { allowed: true };
  },
  evaluate: (state) => {
    const pr = state.remote.pullRequests.find((p) => p.headBranch === 'feature/dark-button');
    const squashMerged = pr?.status === 'merged' && pr.mergeStrategy === 'squash';
    const deletedRemote =
      state.remote.branches['feature/dark-button'] === undefined &&
      state.deletedRemoteBranches.includes('feature/dark-button');

    const items: StageCheckItem[] = [
      { id: 'squash-pr', label: 'PR #1 を「Squash and merge」で 1 コミットに統合する', done: Boolean(squashMerged) },
      { id: 'del-remote', label: 'git push origin --delete feature/dark-button で不要リモートブランチを削除する', done: Boolean(squashMerged && deletedRemote) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_9_3: StageDefinition = {
  id: '9-3',
  code: '9-3',
  worldId: 9,
  stepInWorld: 3,
  number: 35,
  difficulty: 2,
  title: 'セキュリティ複合監査（SQLi・.env混入・安全PR）',
  subtitle: '3件のPRからSQLインジェクションと本番.env流出を見抜き、的確に処置せよ！',
  role: 'maintainer',
  xpReward: 350,
  repoName: 'enterprise-api',
  defaultTab: 'pulls',
  commandsLearned: ['SQLインジェクション検閲', '機密.env却下', '管理者トリアージ'],
  story:
    'エンタープライズ本番APIへ同時に3件のPRが届きました！① PR #1（ユニットテスト追加）は安全なのでマージ ② PR #2（ユーザー検索SQL）は文字列連結による **SQLインジェクション脆弱性** があるため `Request changes` → Botによるプレースホルダ（`?`）修正を再確認してマージ ③ PR #3（環境設定追加）は本番DBパスワード入りの `.env` を丸ごと含めているため **`Close pull request`** で即却下しましょう！',
  clearSummary:
    'SQLインジェクションのプレースホルダ化指導・機密`.env`コミットの即却下・安全テストPRの迅速承認という、シニア管理者のセキュリティ複合監査を完遂しました！',
  hints: [
    'ステップ1: PR #1（テスト追加）は安全なので `Files changed` 確認後に「Merge pull request」。',
    'ステップ2: PR #2（ユーザー検索）は `"SELECT * FROM users WHERE name = \'" + query + "\'"` が危険！`Request changes` を送ると `dev-kenji` Bot がパラメータバインド（`?`）へ修正Pushするので再確認してマージ。',
    'ステップ3: PR #3 は本番パスワード入りの `.env` ファイルを含んでいます！マージせず「Close pull request」で却下すればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'enterprise-api',
      initialMessage: 'chore: エンタープライズAPI基盤',
      files: {
        '.gitignore': 'node_modules/\n.env\n',
        'src/userRepo.ts':
          'export function findUserByName(db: { query: (sql: string, params?: string[]) => unknown }, name: string) {\n  return db.query("SELECT * FROM users WHERE name = ?", [name]);\n}\n',
      },
    });

    repo = commitDirectlyToRemote(repo, {
      branch: 'test/user-repo-unit',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'test: userRepo の正常系ユニットテストを追加',
      patchFiles: {
        'src/userRepo.test.ts':
          'export const TEST_CASE = "findUserByName returns matching user";\n',
      },
    }).state;
    const pr1 = createPullRequest(repo, {
      title: 'test: userRepo のユニットテストを追加',
      description: '検索関数の単体テストを追加しました。安全です。',
      baseBranch: 'main',
      headBranch: 'test/user-repo-unit',
      author: 'dev-hanako',
    });
    if (pr1.ok) repo = pr1.state;

    repo = commitDirectlyToRemote(repo, {
      branch: 'feat/user-search-email',
      fromBranch: 'main',
      author: 'dev-kenji',
      message: 'feat: メールアドレス検索クエリを追加',
      patchFiles: {
        'src/userRepo.ts':
          'export function findUserByEmail(db: { query: (sql: string, params?: string[]) => unknown }, email: string) {\n  const sql = "SELECT * FROM users WHERE email = \'" + email + "\'";\n  return db.query(sql);\n}\n',
      },
    }).state;
    const pr2 = createPullRequest(repo, {
      title: 'feat: メールアドレスによるユーザー検索を追加',
      description: 'findUserByEmail を追加しました。確認お願いします！',
      baseBranch: 'main',
      headBranch: 'feat/user-search-email',
      author: 'dev-kenji',
    });
    if (pr2.ok) repo = pr2.state;

    repo = commitDirectlyToRemote(repo, {
      branch: 'chore/add-prod-env',
      fromBranch: 'main',
      author: 'dev-sato',
      message: 'chore: 本番用 .env 設定をリポジトリへ追加',
      patchFiles: {
        '.env': 'DB_HOST=prod-db.internal\nDB_PASSWORD=super_secret_prod_999\n',
      },
    }).state;
    const pr3 = createPullRequest(repo, {
      title: 'chore: 本番環境設定ファイル（.env）を追加',
      description: 'チーム全員で共有しやすいように .env をコミットしました！',
      baseBranch: 'main',
      headBranch: 'chore/add-prod-env',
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

    if (
      pr.headBranch === 'feat/user-search-email' &&
      (headTree['src/userRepo.ts'] ?? '').includes('" + email + "')
    ) {
      return {
        allowed: false,
        reason:
          '⚠️ SQLインジェクション脆弱性を検出！SQL文字列へ直接 `+ email` を連結しています。`Request changes` でプレースホルダ（`?`）によるパラメータバインドへ修正を依頼してください。',
      };
    }
    if (pr.headBranch === 'chore/add-prod-env' && headTree['.env'] !== undefined) {
      return {
        allowed: false,
        reason:
          '⚠️ 本番DBパスワード（.env）流出ブロック！機密設定ファイルをリポジトリへ含めてはいけません。「Close pull request」で即却下してください。',
      };
    }
    return { allowed: true };
  },
  onPrReviewed: (state, runtime, prNumber, reviewState) => {
    if (reviewState !== 'changes_requested') return null;
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return null;

    if (pr.headBranch === 'feat/user-search-email' && !runtime.botFixedPr) {
      const fixed = commitDirectlyToRemote(state, {
        branch: 'feat/user-search-email',
        author: 'dev-kenji',
        authorRole: '開発者Bot',
        message: 'fix: SQLインジェクション対策としてプレースホルダ（?）バインドへ修正',
        patchFiles: {
          'src/userRepo.ts':
            'export function findUserByEmail(db: { query: (sql: string, params?: string[]) => unknown }, email: string) {\n  return db.query("SELECT * FROM users WHERE email = ?", [email]);\n}\n',
        },
        prFollowUpComment:
          '重大なご指摘ありがとうございます！文字列連結をやめ、パラメータバインド `db.query("SELECT * FROM users WHERE email = ?", [email])` に修正して再Pushしました！再確認のうえマージをお願いします。',
      });
      return {
        state: fixed.state,
        runtime: { ...runtime, botFixedPr: true },
        notifications: [
          {
            title: 'dev-kenji がSQLi対策コミットを再Pushしました！',
            body: 'PR #2 が安全なプレースホルダ検索へ修正されました。再確認してマージしましょう。',
            tone: 'success',
          },
        ],
        terminalLines: [
          { text: '🤖 [dev-kenji] PR #2 へ修正コミットをPushしました: SQLプレースホルダ化', tone: 'success' },
        ],
        focusPrNumber: prNumber,
      };
    }

    if (pr.headBranch === 'chore/add-prod-env') {
      const reply = addPullRequestReview(state, prNumber, {
        author: 'dev-sato',
        authorRole: '開発者Bot',
        body: '申し訳ありません！本番パスワード入り `.env` は絶対にGitへ含めるべきではありませんでした。このPRは **`Close pull request`** で破棄してください！',
      });
      if (!reply.ok) return null;
      return {
        state: reply.state,
        runtime,
        notifications: [
          { title: 'dev-sato からの返信', body: 'PR #3（.env混入）は「Close pull request」で却下しましょう。', tone: 'warning' },
        ],
        focusPrNumber: prNumber,
      };
    }

    return null;
  },
  evaluate: (state) => {
    const pr1 = state.remote.pullRequests.find((p) => p.headBranch === 'test/user-repo-unit');
    const pr2 = state.remote.pullRequests.find((p) => p.headBranch === 'feat/user-search-email');
    const pr3 = state.remote.pullRequests.find((p) => p.headBranch === 'chore/add-prod-env');
    const remoteMainHash = state.remote.branches['main'];
    const mainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const safeSql =
      (mainTree['src/userRepo.ts'] ?? '').includes('WHERE email = ?') &&
      !(mainTree['src/userRepo.ts'] ?? '').includes('+ email +');
    const envBlocked = mainTree['.env'] === undefined;

    const items: StageCheckItem[] = [
      { id: 'pr1', label: 'PR #1（安全なユニットテスト追加）をマージする', done: pr1?.status === 'merged' },
      { id: 'pr2', label: 'PR #2（SQLi脆弱性）を差し戻し→プレースホルダ修正確認後にマージする', done: Boolean(pr2?.everRequestedChanges && pr2?.status === 'merged' && safeSql) },
      { id: 'pr3', label: 'PR #3（本番 .env 混入）を Close pull request で却下する', done: Boolean(pr3?.status === 'closed' && envBlocked) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_9_4: StageDefinition = {
  id: '9-4',
  code: '9-4',
  worldId: 9,
  stepInWorld: 4,
  number: 36,
  difficulty: 3,
  isBoss: true,
  title: '真の最終試練：bisect原因特定 → 競合解消 → Squash → v4.0.0出荷',
  subtitle: '全36ステージの総決算！二分探索・修正PR・競合解消・Squash統合・v4.0.0タグ公開を完遂せよ！',
  role: 'collaborator',
  xpReward: 500,
  repoName: 'gitrole-v4-enterprise',
  defaultTab: 'commits',
  commandsLearned: ['git bisect', 'git pull競合解消', 'PR Squashマージ', 'git tag v4.0.0'],
  story:
    '全9ワールド・36ステージの**真の最終決戦**！`v3.0.0` 以降で `gateway.ts` の `RATE_LIMIT` が `0` に壊れました。\n① **`git bisect`**（`start` → `bad` → `good v3.0.0` → 確認 → `reset`）で原因コミットを特定\n② 新ブランチ（例: `fix/v4-gateway`）で `gateway.ts` を `RATE_LIMIT = 100` かつ `VERSION = "4.0.0"` へ修正・コミット（直後に別メンバーが `origin/main` を先行更新！）\n③ `git pull origin main` でコンフリクトを解消・コミット＆Push → PR を作成して **`Squash and merge`** でマージ\n④ `main` を最新化し、`git tag v4.0.0` → `git push origin v4.0.0` でエンタープライズ出荷を完遂せよ！',
  clearSummary:
    'おめでとうございます！！`git bisect`・ブランチ修正・コンフリクト解消・`Squash and merge`・最新同期・`v4.0.0` タグ出荷まで、全9ワールド・36ステージを完全制覇しました！あなたは真の GitRole グランドマスターです！',
  hints: [
    'ステップ1: `git bisect start` → `git bisect bad` → `git bisect good v3.0.0` を実行。各チェックアウトで `cat gateway.ts` を確認（`RATE_LIMIT = 100` なら `good`、`0` なら `bad`）し、特定できたら `git bisect reset` で `main` に戻ります。',
    'ステップ2: `git switch -c fix/v4-gateway` → `gateway.ts` を `RATE_LIMIT = 100` かつ `VERSION = "4.0.0"` に編集保存 → `git add .` → `git commit -m "fix: v4.0.0 ゲートウェイ修正"`。通知が出たら `git pull origin main` で競合を解消（`100` と `"4.0.0"` を残す）→ `git add gateway.ts` → `git commit -m "merge: 競合解消"` → `git push -u origin fix/v4-gateway`。',
    'ステップ3: Pull requests タブで PR を作成し、ドロップダウンから「**Squash and merge**」でマージ → `git switch main` → `git pull origin main` → `git tag v4.0.0` → `git push origin v4.0.0` で完全制覇！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'gitrole-v4-enterprise',
      initialMessage: 'release: v3.0.0 安定版ゲートウェイ',
      author: 'release-bot',
      files: {
        'gateway.ts':
          'export const VERSION = "3.0.0";\nexport const RATE_LIMIT = 100;\nexport const REGION = "ap-northeast-1";\n',
        'README.md': '# GitRole Enterprise v4\n\n全36ステージの最終試練です。\n',
      },
    });
    repo = executeCommand(repo, 'git tag v3.0.0').state;

    repo = writeWorkingFile(repo, 'README.md', '# GitRole Enterprise v4\n\n- 監視ログ設定を追加\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "docs: 運用ガイドを追記"', 'dev-hanako').state;

    // 3番目のコミットでバグ混入
    repo = writeWorkingFile(
      repo,
      'gateway.ts',
      'export const VERSION = "3.0.0";\nexport const RATE_LIMIT = 0; // 設定ミスで全リクエスト拒否状態！\nexport const REGION = "ap-northeast-1";\n',
    );
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "chore: ゲートウェイ設定値を一括更新"', 'dev-taro').state;

    repo = writeWorkingFile(repo, 'health.ts', 'export const HEALTHY = true;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: ヘルスチェック追加"', 'dev-yuka').state;

    repo = writeWorkingFile(repo, 'audit.ts', 'export const AUDIT_MODE = "strict";\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: 監査ログモード追加"', 'dev-hanako').state;

    // origin/main もここへ同期した状態でスタート
    repo = executeCommand(repo, 'git push origin main').state;
    repo = executeCommand(repo, 'git push origin v3.0.0').state;
    return repo;
  },
  getQuickChips: (state, runtime) => {
    if (state.bisectState) {
      if (state.bisectState.foundBadHash) {
        return [{ label: 'git bisect reset', command: 'git bisect reset', executeImmediately: true }];
      }
      if (!state.bisectState.badHash) {
        return [
          { label: 'git bisect bad', command: 'git bisect bad', executeImmediately: true },
          { label: 'git bisect good v3.0.0', command: 'git bisect good v3.0.0', executeImmediately: true },
        ];
      }
      if (state.bisectState.goodHashes.length === 0) {
        return [{ label: 'git bisect good v3.0.0', command: 'git bisect good v3.0.0', executeImmediately: true }];
      }
      return [
        { label: 'cat gateway.ts', command: 'cat gateway.ts', executeImmediately: true },
        { label: 'git bisect good', command: 'git bisect good', executeImmediately: true },
        { label: 'git bisect bad', command: 'git bisect bad', executeImmediately: true },
      ];
    }

    const foundBisect = state.bisectFoundHashes.length > 0;
    if (!foundBisect) {
      return [
        { label: 'git bisect start', command: 'git bisect start', executeImmediately: true },
        { label: 'cat gateway.ts', command: 'cat gateway.ts', executeImmediately: true },
      ];
    }

    const current = getCurrentBranch(state) ?? 'main';
    const prMerged = state.remote.pullRequests.some((p) => p.status === 'merged');
    if (state.mergeState && state.mergeState.conflictedFiles.length > 0) {
      return [
        { label: 'git add gateway.ts', command: 'git add gateway.ts', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (state.mergeState && state.mergeState.conflictedFiles.length === 0) {
      return [{ label: 'git commit -m "merge: v4競合を解消"', command: 'git commit -m "merge: v4競合を解消"', executeImmediately: true }];
    }
    if (prMerged) {
      if (current !== 'main') return [{ label: 'git switch main', command: 'git switch main', executeImmediately: true }];
      if (state.branches['main'] !== state.remote.branches['main']) {
        return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
      }
      if (!state.tags['v4.0.0']) return [{ label: 'git tag v4.0.0', command: 'git tag v4.0.0', executeImmediately: true }];
      return [{ label: 'git push origin v4.0.0', command: 'git push origin v4.0.0', executeImmediately: true }];
    }
    if (current === 'main') {
      return [{ label: 'git switch -c fix/v4-gateway', command: 'git switch -c fix/v4-gateway', executeImmediately: true }];
    }
    if (runtime.teammateBotPushed && state.conflictsEncountered === 0) {
      return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
    }
    if (state.conflictsEncountered > 0) {
      return [{ label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true }];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "fix: v4.0.0 ゲートウェイ修正"', command: 'git commit -m "fix: v4.0.0 ゲートウェイ修正"', executeImmediately: false },
    ];
  },
  beforeMergeGuard: (_state, _prNumber, strategy) => {
    if (strategy !== 'squash') {
      return {
        allowed: false,
        reason:
          '💡 最終リリースは履歴をクリーンに保つため、マージ方式ドロップダウンから「Squash and merge」を選択してマージしてください！',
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
      message: 'hotfix: gateway.ts に緊急リージョンパッチ適用',
      patchFiles: {
        'gateway.ts':
          'export const VERSION = "3.0.1-hotfix";\nexport const RATE_LIMIT = 50;\nexport const REGION = "ap-northeast-1";\n',
      },
    });

    return {
      state: updated.state,
      runtime: { ...runtime, teammateBotPushed: true },
      notifications: [
        {
          title: 'origin/main に緊急パッチが入りました！',
          body: 'teammate-ken が gateway.ts を先行更新しました。`git pull origin main` でコンフリクトを解消しましょう！',
          tone: 'warning',
        },
      ],
      terminalLines: [
        { text: '📢 [チーム通知] teammate-ken が origin/main の gateway.ts を更新しました！"git pull origin main" を実行してください。', tone: 'warning' },
      ],
    };
  },
  evaluate: (state, runtime) => {
    const culprit = Object.values(state.commits).find((c) =>
      c.message.includes('ゲートウェイ設定値を一括更新'),
    );
    const didBisect = Boolean(
      culprit && state.bisectFoundHashes.includes(culprit.hash) && state.bisectState === null,
    );
    const hasResolved =
      state.conflictsEncountered > 0 &&
      state.mergeState === null &&
      Object.values(state.commits).some(
        (c) => c.parents.length >= 2 && treeHasNoConflictMarkers(c.tree),
      );
    const mergedPr = state.remote.pullRequests.find(
      (p) => p.headBranch !== 'main' && p.status === 'merged' && p.mergeStrategy === 'squash',
    );
    const remoteMainHash = state.remote.branches['main'];
    const remoteMainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const gatewayCode = remoteMainTree['gateway.ts'] ?? '';
    const v4Ready =
      gatewayCode.includes('4.0.0') &&
      /RATE_LIMIT\s*=\s*100/.test(gatewayCode) &&
      treeHasNoConflictMarkers(remoteMainTree);
    const pushedTag = Boolean(
      state.remote.tags['v4.0.0'] && remoteMainHash && state.remote.tags['v4.0.0'] === remoteMainHash,
    );

    const items: StageCheckItem[] = [
      { id: 'bisect', label: 'git bisect でバグ混入コミットを特定し reset で main に戻る', done: didBisect },
      { id: 'resolve', label: '修正ブランチで競合を解消（RATE_LIMIT=100 & v4.0.0）してコミットする', done: Boolean(runtime.teammateBotPushed) && hasResolved },
      { id: 'squash-pr', label: 'Push → PR作成し「Squash and merge」で origin/main を v4.0.0 にする', done: Boolean(hasResolved && mergedPr && v4Ready) },
      { id: 'tag-v4', label: 'main を最新化し git tag v4.0.0 → git push origin v4.0.0 で出荷する', done: Boolean(didBisect && hasResolved && mergedPr && v4Ready && pushedTag) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_9_STAGES: StageDefinition[] = [
  STAGE_9_1,
  STAGE_9_2,
  STAGE_9_3,
  STAGE_9_4,
];

/** テストや外部参照用のステージ定数ヘルパー */
export function getCulpritShortHashHint(hash: string): string {
  return shortHash(hash);
}
