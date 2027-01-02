import {
  addPullRequestReview,
  commitDirectlyToRemote,
  createInitialRepo,
  createIssue,
  executeCommand,
  extractClosingIssueNumbers,
  getCurrentBranch,
  getWorkingTreeStatus,
  mergePullRequest,
  writeWorkingFile,
} from '../../git/index.ts';
import {
  treeHasNoConflictMarkers,
  type StageCheckItem,
  type StageDefinition,
  type WorldDefinition,
} from '../stageTypes.ts';

export const WORLD_10: WorldDefinition = {
  id: 10,
  title: 'World 10: Issue駆動開発とチーム運用トラブル',
  subtitle: 'Issue確認・アサイン・Closes #N自動クローズ・トリアージ・PR肥大化防止・障害Issue起票',
  role: 'developer',
  stageIds: ['10-1', '10-2', '10-3', '10-4'],
};

const STAGE_10_1: StageDefinition = {
  id: '10-1',
  code: '10-1',
  worldId: 10,
  stepInWorld: 1,
  number: 37,
  difficulty: 1,
  title: 'Issue確認・アサインと Closes #1 自動クローズ',
  subtitle: 'Issue #1 を引き受けて誤字を修正し、PR に Closes #1 を書いて自動連携しよう',
  role: 'developer',
  xpReward: 300,
  repoName: 'issue-login-fix',
  defaultTab: 'issues',
  commandsLearned: ['Issues アサイン', 'Closes #1', 'PR自動クローズ'],
  story:
    '新ワールド **World 10（Issue駆動開発）**！実際の現場では、コードを書く前に必ず **Issue** で「何を・誰が直すか」を共有します。① `Issues` タブで Issue #1 を開き **「自分を担当にする」** を押す → ② 新ブランチを切り `src/loginButton.ts` の `"Lgoin"` を `"Login"` に直して Push → ③ PR 説明に **`Closes #1`** を書いて作成すると、管理者Botのマージと同時に Issue #1 が自動クローズされます！',
  clearSummary:
    'Issue のアサインによる作業重複の防止と、`Closes #1` キーワードで PR マージと同時に Issue を自動クローズする連携ワークフローを習得しました！',
  hints: [
    'ステップ1: `Issues` タブで Issue #1 を開き、「自分を担当にする」ボタンを押して Assignees に `you` を追加します。',
    'ステップ2: `git switch -c fix/login-typo` → `Code` タブで `src/loginButton.ts` の `Lgoin` を `Login` に修正保存 → `git add .` → `git commit -m "fix: ログインボタンの誤字修正"` → `git push -u origin fix/login-typo`。',
    'ステップ3: `Pull requests` タブから PR を作成する際、本文に **`Closes #1`**（ワンクリック挿入ボタンあり）を含めて送信すれば、自動マージと同時に Issue #1 もクローズされてクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'issue-login-fix',
      initialMessage: 'feat: ログインボタン初期実装',
      author: 'dev-hanako',
      files: {
        'src/loginButton.ts':
          'export const LOGIN_BUTTON_LABEL = "Lgoin";\nexport function getLoginLabel(): string {\n  return LOGIN_BUTTON_LABEL;\n}\n',
        'README.md': '# Issue Login Fix\n\nIssue #1 を確認して修正 PR（`Closes #1`）を作成しましょう。\n',
      },
    });
    const issue = createIssue(repo, {
      title: 'ログインボタンのラベルが「Lgoin」と誤字になっている',
      body: '## 期待動作\nボタン表示が `Login` であること。\n\n## 実際の動作\n`src/loginButton.ts` で `"Lgoin"` と表示されています。\n\n## 再現手順\n1. トップ画面を開く\n2. 右上のログインボタンを確認する',
      author: 'qa-bot',
      labels: ['bug'],
    });
    if (issue.ok) repo = issue.state;
    return repo;
  },
  getQuickChips: (state) => {
    const current = getCurrentBranch(state) ?? 'main';
    if (current === 'main') {
      return [
        { label: 'git switch -c fix/login-typo', command: 'git switch -c fix/login-typo', executeImmediately: true },
        { label: 'cat src/loginButton.ts', command: 'cat src/loginButton.ts', executeImmediately: true },
      ];
    }
    return [
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "fix: ログインボタン誤字修正"', command: 'git commit -m "fix: ログインボタン誤字修正"', executeImmediately: false },
      { label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true },
    ];
  },
  onPrCreated: (state, runtime, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return null;
    const headHash = state.remote.branches[pr.headBranch];
    const tree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};
    const labelFixed =
      (tree['src/loginButton.ts'] ?? '').includes('"Login"') &&
      !(tree['src/loginButton.ts'] ?? '').includes('Lgoin');
    const linksIssue1 = extractClosingIssueNumbers(`${pr.title}\n${pr.description}`).includes(1);

    if (!labelFixed || !linksIssue1) {
      const reasons: string[] = [];
      if (!labelFixed) reasons.push('`src/loginButton.ts` の `"Lgoin"` を `"Login"` に修正してください。');
      if (!linksIssue1) reasons.push('PR の説明（本文）に **`Closes #1`** を記載して Issue #1 と紐付けてください。');
      const rej = addPullRequestReview(state, prNumber, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'changes_requested',
        body: `ご確認お願いします：\n- ${reasons.join('\n- ')}`,
      });
      if (!rej.ok) return null;
      return {
        state: rej.state,
        runtime,
        notifications: [
          {
            title: '管理者Botから確認依頼',
            body: !linksIssue1 ? 'PR説明に「Closes #1」を含めてください。' : 'src/loginButton.ts の誤字修正を確認してください。',
            tone: 'warning',
          },
        ],
        focusPrNumber: prNumber,
      };
    }

    const approve = addPullRequestReview(state, prNumber, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! 誤字修正と `Closes #1` 連携を確認しました。自動マージして Issue #1 をクローズします！',
    });
    if (!approve.ok) return null;
    const merged = mergePullRequest(approve.state, prNumber, 'reviewer-bot', '管理者Bot');
    if (!merged.ok) return null;

    return {
      state: merged.state,
      runtime,
      notifications: [
        {
          title: 'PR自動マージ＆Issue #1 自動クローズ！',
          body: 'Closes #1 の連携により Issue #1 も自動で閉じられました。',
          tone: 'success',
        },
      ],
      switchTab: 'issues',
      focusIssueNumber: 1,
    };
  },
  evaluate: (state) => {
    const issue1 = state.remote.issues.find((i) => i.number === 1);
    const assigned = Boolean(issue1?.assignees.includes('you'));
    const closedByPr = Boolean(issue1?.status === 'closed' && issue1.closedByPrNumber);

    const items: StageCheckItem[] = [
      { id: 'assign', label: 'Issues タブで Issue #1 に自分（you）を担当アサインする', done: assigned },
      { id: 'fix-pr', label: '誤字修正＆「Closes #1」付き PR を作成し Issue #1 を自動クローズする', done: closedByPr },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_10_2: StageDefinition = {
  id: '10-2',
  code: '10-2',
  worldId: 10,
  stepInWorld: 2,
  number: 38,
  difficulty: 2,
  title: 'Issue トリアージ（重複クローズ・再現手順確認）',
  subtitle: '3件の Issue を仕分けし、重複報告の整理と情報不足ユーザーへの丁寧なヒアリングを行おう',
  role: 'maintainer',
  xpReward: 320,
  repoName: 'issue-triage',
  defaultTab: 'issues',
  commandsLearned: ['duplicate ラベル', 'needs-repro ラベル', 'Issue トリアージ'],
  story:
    '管理者として、毎日届く **Issue の仕分け（トリアージ）** を行います！\n- **Issue #1**（再現手順ありの検索バグ）→ ラベル `bug` が付いていることを確認し **自分を担当にする**\n- **Issue #2**（Issue #1 と同一の重複報告）→ ラベル **`duplicate`** を付けて **Close issue**\n- **Issue #3**（「たまに動かない」だけの情報不足）→ ラベル **`needs-repro`** を付けて、再現手順・環境を確認する**コメントを投稿**しましょう！',
  clearSummary:
    '本物の不具合をアサインし、重複を `duplicate` で整理し、情報不足の報告に `needs-repro` でヒアリングする現場のトリアージ力を習得しました！',
  hints: [
    'ステップ1: Issue #1 を開き、`bug` ラベルを確認して「自分を担当にする」を押します。',
    'ステップ2: Issue #2 を開き、`duplicate` ラベルをオンにして「Close issue」で閉じます。',
    'ステップ3: Issue #3 を開き、`needs-repro` ラベルをオンにして、定型文チップ「再現手順の依頼」などでコメントを投稿すればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'issue-triage',
      initialMessage: 'chore: 検索アプリの初期構成',
      files: {
        'src/search.ts': 'export function searchItems(q: string) {\n  return q.trim();\n}\n',
      },
    });
    const i1 = createIssue(repo, {
      title: '検索結果が0件のとき画面が真っ白になる',
      body: '## 再現手順\n1. 検索バーに `zzzzz` と入力して Enter\n2. 結果配列が空になった直後にクラッシュ\n\n## 環境\nChrome / macOS',
      author: 'user-a',
      labels: ['bug'],
    });
    if (i1.ok) repo = i1.state;
    const i2 = createIssue(repo, {
      title: '検索画面が白くなる',
      body: '見つからない言葉を入れると真っ白になります。',
      author: 'user-b',
      labels: [],
    });
    if (i2.ok) repo = i2.state;
    const i3 = createIssue(repo, {
      title: 'たまに動かないです。直してください',
      body: '昨日から調子が悪いです。急ぎお願いします。',
      author: 'user-c',
      labels: [],
    });
    if (i3.ok) repo = i3.state;
    return repo;
  },
  getQuickChips: () => [
    { label: 'git status', command: 'git status', executeImmediately: true },
    { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
  ],
  evaluate: (state) => {
    const i1 = state.remote.issues.find((i) => i.number === 1);
    const i2 = state.remote.issues.find((i) => i.number === 2);
    const i3 = state.remote.issues.find((i) => i.number === 3);

    const ok1 = Boolean(i1 && i1.status === 'open' && i1.labels.includes('bug') && i1.assignees.includes('you'));
    const ok2 = Boolean(i2 && i2.status === 'closed' && i2.labels.includes('duplicate'));
    const ok3 = Boolean(
      i3 &&
        i3.status === 'open' &&
        i3.labels.includes('needs-repro') &&
        i3.events.some((e) => e.type === 'comment' && e.author === 'you'),
    );

    const items: StageCheckItem[] = [
      { id: 'issue-1', label: 'Issue #1: bug ラベル維持＋自分を担当にアサインする', done: ok1 },
      { id: 'issue-2', label: 'Issue #2（重複）: duplicate ラベルを付けて Close issue', done: ok2 },
      { id: 'issue-3', label: 'Issue #3（情報不足）: needs-repro を付けてコメント返信', done: ok3 },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_10_3: StageDefinition = {
  id: '10-3',
  code: '10-3',
  worldId: 10,
  stepInWorld: 3,
  number: 39,
  difficulty: 2,
  title: 'PR肥大化・仕様ズレ防止（最小差分PR）',
  subtitle: 'ついで修正が混ざった3ファイルから不要変更を戻し、Issue #1 だけの最小PRを出そう',
  role: 'developer',
  xpReward: 330,
  repoName: 'minimal-pr-craft',
  defaultTab: 'code',
  commandsLearned: ['git restore', '最小差分PR', 'Closes #1'],
  story:
    '現場でよくある **「PR が関係ない修正まで肥大化してレビュー不能になる問題」**！Issue #1 の依頼は **`src/config.ts` の `TIMEOUT_MS` を `5000` にするだけ** なのに、作業ツリーにはついでに触った `src/theme.css` と `src/analytics.ts` の変更が混ざっています。① `git restore src/theme.css src/analytics.ts` で不要な変更を戻す → ② `src/config.ts` だけコミット＆Push → ③ **`Closes #1`** を入れて PR 作成しましょう！',
  clearSummary:
    '「1 Issue / 1 PR＝1目的」の最小差分に整えることで、レビュー速度が劇的に上がり、無関係なバグ混入やコンフリクトも大幅に減らせます！',
  hints: [
    'ステップ1: `git status` と `git diff` で変更された3ファイルを確認し、`git restore src/theme.css src/analytics.ts` で無関係な2ファイルを元に戻します。',
    'ステップ2: `git add src/config.ts` → `git commit -m "fix: TIMEOUT_MSを5000msに変更"` → `git push -u origin fix/timeout`。',
    'ステップ3: `Pull requests` タブから **`Closes #1`** を本文に含めて PR を作成すると、最小差分チェックを通過して自動マージ＆クリア！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'minimal-pr-craft',
      initialMessage: 'chore: 設定ファイルとUIの初期構成',
      files: {
        'src/config.ts': 'export const TIMEOUT_MS = 3000;\nexport const RETRY_COUNT = 2;\n',
        'src/theme.css': '.btn { border-radius: 6px; }\n',
        'src/analytics.ts': 'export const TRACKING_ENABLED = true;\n',
      },
    });
    const issue = createIssue(repo, {
      title: 'APIタイムアウト（TIMEOUT_MS）を 5000ms へ引き上げ',
      body: '通信が不安定な環境でのエラーを減らすため、`src/config.ts` の `TIMEOUT_MS` を `5000` に変更してください。\n\n※ スタイルや計測設定など無関係なファイルは含めないでください。',
      author: 'lead-bot',
      labels: ['enhancement'],
      assignees: ['you'],
    });
    if (issue.ok) repo = issue.state;

    repo = executeCommand(repo, 'git switch -c fix/timeout').state;
    repo = writeWorkingFile(repo, 'src/config.ts', 'export const TIMEOUT_MS = 5000;\nexport const RETRY_COUNT = 2;\n');
    repo = writeWorkingFile(repo, 'src/theme.css', '.btn { border-radius: 24px; background: pink; }\n');
    repo = writeWorkingFile(repo, 'src/analytics.ts', 'export const TRACKING_ENABLED = false;\n');
    return repo;
  },
  getQuickChips: (state) => {
    const st = getWorkingTreeStatus(state);
    const hasNoise = st.unstaged.some((f) => f.path === 'src/theme.css' || f.path === 'src/analytics.ts');
    if (hasNoise) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git restore src/theme.css src/analytics.ts', command: 'git restore src/theme.css src/analytics.ts', executeImmediately: true },
      ];
    }
    return [
      { label: 'git add src/config.ts', command: 'git add src/config.ts', executeImmediately: true },
      { label: 'git commit -m "fix: TIMEOUT_MSを5000msへ変更"', command: 'git commit -m "fix: TIMEOUT_MSを5000msへ変更"', executeImmediately: false },
      { label: 'git push -u origin fix/timeout', command: 'git push -u origin fix/timeout', executeImmediately: true },
    ];
  },
  onPrCreated: (state, runtime, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return null;
    const headHash = state.remote.branches[pr.headBranch];
    const mainHash = state.remote.branches['main'];
    const headTree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};
    const mainTree = mainHash ? state.remote.commits[mainHash]?.tree ?? {} : {};

    const configOk = (headTree['src/config.ts'] ?? '').includes('5000');
    const themeUntouched = headTree['src/theme.css'] === mainTree['src/theme.css'];
    const analyticsUntouched = headTree['src/analytics.ts'] === mainTree['src/analytics.ts'];
    const linksIssue1 = extractClosingIssueNumbers(`${pr.title}\n${pr.description}`).includes(1);

    if (!configOk || !themeUntouched || !analyticsUntouched || !linksIssue1) {
      const notes: string[] = [];
      if (!themeUntouched) notes.push('`src/theme.css` の無関係な変更が混ざっています。');
      if (!analyticsUntouched) notes.push('`src/analytics.ts` の無関係な変更が混ざっています。');
      if (!configOk) notes.push('`src/config.ts` の `TIMEOUT_MS` を `5000` にしてください。');
      if (!linksIssue1) notes.push('本文に `Closes #1` を記載してください。');
      const rej = addPullRequestReview(state, prNumber, {
        author: 'reviewer-bot',
        authorRole: '管理者Bot',
        reviewState: 'changes_requested',
        body: `最小差分チェックで差し戻し：\n- ${notes.join('\n- ')}`,
      });
      if (!rej.ok) return null;
      return {
        state: rej.state,
        runtime,
        notifications: [{ title: 'PRが肥大化しています', body: '無関係な変更を外し、Closes #1 を確認してください。', tone: 'warning' }],
        focusPrNumber: prNumber,
      };
    }

    const approve = addPullRequestReview(state, prNumber, {
      author: 'reviewer-bot',
      authorRole: '管理者Bot',
      reviewState: 'approved',
      body: 'LGTM! `src/config.ts` のみの完璧な最小差分 PR です。自動マージします！',
    });
    if (!approve.ok) return null;
    const merged = mergePullRequest(approve.state, prNumber, 'reviewer-bot', '管理者Bot');
    if (!merged.ok) return null;
    return {
      state: merged.state,
      runtime,
      notifications: [{ title: '最小差分PRが自動マージされました！', body: 'Issue #1 も自動でクローズされました。', tone: 'success' }],
      switchTab: 'issues',
      focusIssueNumber: 1,
    };
  },
  evaluate: (state) => {
    const issue1 = state.remote.issues.find((i) => i.number === 1);
    const mainHash = state.remote.branches['main'];
    const mainTree = mainHash ? state.remote.commits[mainHash]?.tree ?? {} : {};
    const configClean =
      (mainTree['src/config.ts'] ?? '').includes('5000') &&
      (mainTree['src/theme.css'] ?? '').includes('border-radius: 6px') &&
      (mainTree['src/analytics.ts'] ?? '').includes('TRACKING_ENABLED = true');
    const st = getWorkingTreeStatus(state);

    const items: StageCheckItem[] = [
      { id: 'restore-noise', label: '無関係な theme.css と analytics.ts を元に戻す', done: st.unstaged.every((f) => f.path === 'src/config.ts') },
      { id: 'clean-merge', label: 'src/config.ts のみの最小PR（Closes #1）をマージ完了する', done: Boolean(issue1?.status === 'closed' && configClean) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_10_4: StageDefinition = {
  id: '10-4',
  code: '10-4',
  worldId: 10,
  stepInWorld: 4,
  number: 40,
  difficulty: 3,
  isBoss: true,
  title: '障害Issue起票 → 横断調査 → 競合解消 → 自動クローズ',
  subtitle: 'インシデント発見から記録・調査・競合解消・PRクローズまで一気通貫で指揮しよう',
  role: 'collaborator',
  xpReward: 400,
  repoName: 'incident-issue-flow',
  defaultTab: 'issues',
  commandsLearned: ['Issue起票', 'git grep', '競合解消', 'Closes #1'],
  story:
    'World 10 ボス戦！本番 API クライアントに **暗号化なしの旧 URL（`http://insecure.local`）** が残っている障害を発見しました！\n① まず **`Issues` タブで `incident`（または `bug`）ラベル付きの障害 Issue を新規起票**\n② **`git grep insecure.local`** で対象ファイルを特定し、新ブランチ（例: `fix/https-endpoint`）で `https://api.secure.example` へ修正コミット（直後に別メンバーが `origin/main` を先行更新！）\n③ `git pull origin main` でコンフリクト解消＆Push\n④ **`Closes #1`** を含めて PR 作成 → マージすれば自動クローズ＆World 10 制覇！',
  clearSummary:
    '発見した障害をまず Issue で記録し、`git grep` で調査、競合解消して `Closes #1` で証跡を残しながらクローズする一流の障害運用サイクルを完遂しました！',
  hints: [
    'ステップ1: `Issues` タブの「New issue」でタイトルを入力し、`incident` ラベルを選んで Issue #1 を起票します。',
    'ステップ2: ターミナルで `git grep insecure.local` を実行 → `git switch -c fix/https-endpoint` → `Code` タブで `src/client.ts` の URL を `https://api.secure.example` に変更保存 → `git add .` → `git commit -m "fix: HTTPSエンドポイントへ変更"`。',
    'ステップ3: Bot 更新後、`git pull origin main` で `src/client.ts` の競合を解消（HTTPS URL を残す）→ `git add .` → `git commit -m "merge: 競合解消"` → `git push -u origin fix/https-endpoint` → `Closes #1` 付き PR を作成してマージ！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'incident-issue-flow',
      initialMessage: 'chore: APIクライアント構成',
      files: {
        'src/client.ts': 'export const API_URL = "http://insecure.local";\nexport const CLIENT_NAME = "gitrole-web";\n',
        'src/status.ts': 'export const STATUS = "ok";\n',
      },
    }),
  getQuickChips: (state, runtime) => {
    const current = getCurrentBranch(state) ?? 'main';
    if (state.mergeState && state.mergeState.conflictedFiles.length > 0) {
      return [
        { label: 'git add src/client.ts', command: 'git add src/client.ts', executeImmediately: true },
        { label: 'git status', command: 'git status', executeImmediately: true },
      ];
    }
    if (state.mergeState && state.mergeState.conflictedFiles.length === 0) {
      return [{ label: 'git commit -m "merge: 競合解消"', command: 'git commit -m "merge: 競合解消"', executeImmediately: true }];
    }
    if (current === 'main') {
      return [
        { label: 'git grep insecure.local', command: 'git grep insecure.local', executeImmediately: true },
        { label: 'git switch -c fix/https-endpoint', command: 'git switch -c fix/https-endpoint', executeImmediately: true },
      ];
    }
    if (runtime.teammateBotPushed && state.conflictsEncountered === 0) {
      return [{ label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true }];
    }
    if (state.conflictsEncountered > 0) {
      return [{ label: `git push -u origin ${current}`, command: `git push -u origin ${current}`, executeImmediately: true }];
    }
    return [
      { label: 'git grep insecure.local', command: 'git grep insecure.local', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m "fix: HTTPSエンドポイントへ変更"', command: 'git commit -m "fix: HTTPSエンドポイントへ変更"', executeImmediately: false },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action === 'grep') {
      return { state, runtime: { ...runtime, inspectedHistory: true }, notifications: [] };
    }
    if (runtime.teammateBotPushed) return null;
    if (result.action !== 'commit' || result.exitCode !== 0) return null;
    const current = getCurrentBranch(state);
    if (!current || current === 'main') return null;

    const updated = commitDirectlyToRemote(state, {
      branch: 'main',
      author: 'teammate-ken',
      authorRole: 'チームメンバーBot',
      message: 'chore: CLIENT_NAME を v2 表記に更新',
      patchFiles: {
        'src/client.ts': 'export const API_URL = "http://insecure.local/v2";\nexport const CLIENT_NAME = "gitrole-web-v2";\n',
      },
    });
    return {
      state: updated.state,
      runtime: { ...runtime, teammateBotPushed: true },
      notifications: [
        {
          title: 'origin/main が先行更新されました',
          body: 'teammate-ken が src/client.ts を更新しました。git pull origin main で競合解消しましょう。',
          tone: 'warning',
        },
      ],
    };
  },
  evaluate: (state, runtime) => {
    const incidentIssue = state.remote.issues.find(
      (i) => i.labels.includes('incident') || i.labels.includes('bug'),
    );
    const hasConflictResolved =
      state.conflictsEncountered > 0 &&
      state.mergeState === null &&
      Object.values(state.commits).some(
        (c) => c.parents.length >= 2 && treeHasNoConflictMarkers(c.tree),
      );
    const remoteMainHash = state.remote.branches['main'];
    const mainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const urlSecure =
      (mainTree['src/client.ts'] ?? '').includes('https://api.secure.example') &&
      !(mainTree['src/client.ts'] ?? '').includes('insecure.local');
    const autoClosed = Boolean(incidentIssue && incidentIssue.status === 'closed' && incidentIssue.closedByPrNumber);

    const items: StageCheckItem[] = [
      { id: 'issue', label: 'incident / bug ラベル付きの障害 Issue を起票する', done: Boolean(incidentIssue) },
      { id: 'grep', label: 'git grep で insecure.local を調査する', done: Boolean(runtime.inspectedHistory) || urlSecure },
      { id: 'conflict', label: '修正ブランチで競合を解消してコミットする', done: hasConflictResolved },
      { id: 'close-pr', label: 'Closes #N 付き PR をマージして Issue を自動クローズする', done: urlSecure && autoClosed },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_10_STAGES: StageDefinition[] = [
  STAGE_10_1,
  STAGE_10_2,
  STAGE_10_3,
  STAGE_10_4,
];
