import type { QuickCommandChip } from '../components/TerminalPanel.tsx';
import {
  commitDirectlyToRemote,
  createInitialRepo,
  createIssue,
  createPullRequest,
  deleteWorkingFile,
  executeCommand,
  getCurrentBranch,
  getWorkingTreeStatus,
  gitAdd,
  gitCommit,
  gitPush,
  gitSwitch,
  gitTag,
  writeWorkingFile,
  type GitRepoState,
} from '../git/index.ts';

export const SANDBOX_STORAGE_KEY = 'sandbox-playground';

export type SandboxPresetId = 'standard' | 'conflict' | 'bisect' | 'rebase' | 'incident';

export interface SandboxPresetMeta {
  id: SandboxPresetId;
  label: string;
  description: string;
  welcomeHint: string;
}

export const SANDBOX_PRESETS: SandboxPresetMeta[] = [
  {
    id: 'standard',
    label: '標準プレイグラウンド',
    description: '基本ファイル構成。ブランチ・Issue・PR・stash・tag・.gitignore を自由に試せます。',
    welcomeHint:
      '全Gitコマンド（bisect / rebase / clean / grep / restore --source / revert / reflog 等）とIssue・PR・役割切替を自由に試せます。',
  },
  {
    id: 'conflict',
    label: 'コンフリクト演習用',
    description:
      'feature/my-edit と origin/main が同じ行を変更済み。すぐ git pull origin main で競合解消を練習できます。',
    welcomeHint:
      'プリセット「コンフリクト演習用」を読み込みました！ターミナルで "git pull origin main" を実行すると src/app.ts で競合が発生します。',
  },
  {
    id: 'bisect',
    label: 'Bisect バグ探索用',
    description:
      'v1.0.0〜HEAD 間の6コミットにバグが潜入済み。git bisect start HEAD v1.0.0 で即座に二分探索を試せます。',
    welcomeHint:
      'プリセット「Bisect バグ探索用」を読み込みました！src/discount.ts にバグがあります。"git bisect start HEAD v1.0.0" で原因コミットを二分探索してみましょう。',
  },
  {
    id: 'rebase',
    label: 'Rebase・Squash 整理用',
    description:
      'main が進んだ状態の feature/clean-history（WIP 3コミット）。git rebase main や git merge --squash を練習できます。',
    welcomeHint:
      'プリセット「Rebase・Squash 整理用」を読み込みました！"git rebase main" で一直線化するか、main へ戻って "git merge --squash feature/clean-history" を試してみましょう。',
  },
  {
    id: 'incident',
    label: 'インシデント・Issue演習用',
    description:
      'Open な Issue 2件と誤削除された重要ファイルを用意済み。Issue 連携（Closes #1）と restore --source 復旧を練習できます。',
    welcomeHint:
      'プリセット「インシデント・Issue演習用」を読み込みました！Issues タブの確認と、"git restore config/prod.json" / "git restore --source=HEAD~1 src/billing.ts" での復旧を試してみましょう。',
  },
];

export function getSandboxPresetMeta(presetId: SandboxPresetId): SandboxPresetMeta {
  return SANDBOX_PRESETS.find((p) => p.id === presetId) ?? SANDBOX_PRESETS[0];
}

/** プリセットに応じたサンドボックス初期リポジトリを作成する */
export function createSandboxPresetState(preset: SandboxPresetId = 'standard'): GitRepoState {
  if (preset === 'incident') {
    let state = createInitialRepo({
      owner: 'gitrole-lab',
      repoName: 'sandbox-incident',
      initialMessage: 'chore: 本番APIと課金モジュール初期版',
      author: 'release-bot',
      files: {
        'README.md':
          '# Incident & Issue Sandbox\n\nIssue 管理・`Closes #N` 自動クローズ・誤削除ファイル復元を自由に演習できます。\n',
        'config/prod.json': '{\n  "timeoutMs": 3000,\n  "env": "production"\n}\n',
        'src/billing.ts': 'export function calcFee(amount: number): number {\n  return Math.round(amount * 0.03);\n}\n',
      },
    });
    state = executeCommand(state, 'git rm src/billing.ts').state;
    state = executeCommand(state, 'git commit -m "chore: 誤ってbilling.tsを削除"').state;
    state = deleteWorkingFile(state, 'config/prod.json');

    const i1 = createIssue(state, {
      title: '誤削除された src/billing.ts と config/prod.json を復旧してほしい',
      body: '過去コミット（HEAD~1）と作業ツリーの誤削除を両方復元して PR（`Closes #1`）を出してください。',
      author: 'ops-bot',
      labels: ['incident'],
    });
    if (i1.ok) state = i1.state;
    const i2 = createIssue(state, {
      title: 'たまにエラーになります',
      body: '再現手順・発生環境が未記入の報告です。needs-repro ラベルでヒアリング練習ができます。',
      author: 'user-sample',
      labels: [],
    });
    if (i2.ok) state = i2.state;
    return state;
  }
  if (preset === 'conflict') {
    let state = createInitialRepo({
      owner: 'gitrole-lab',
      repoName: 'sandbox-conflict',
      initialMessage: 'chore: コンフリクト演習用リポジトリ初期化',
      author: 'gitrole-bot',
      files: {
        'README.md': '# Conflict Sandbox\n\n`git pull origin main` でコンフリクト解消を反復練習できます。\n',
        'src/app.ts':
          'export const BANNER_TITLE = "GitRole Portal";\nexport const MAX_ITEMS = 20;\n',
      },
    });
    state = gitSwitch(state, 'feature/my-edit', true).state;
    state = writeWorkingFile(
      state,
      'src/app.ts',
      'export const BANNER_TITLE = "GitRole Portal Pro (Dark)";\nexport const MAX_ITEMS = 20;\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'feat: バナータイトルをPro版へ変更', 'you').state;
    state = commitDirectlyToRemote(state, {
      branch: 'main',
      message: 'chore: バナータイトルを v2 Release 表記へ更新',
      author: 'teammate-bot',
      patchFiles: {
        'src/app.ts':
          'export const BANNER_TITLE = "GitRole Portal v2 (Release)";\nexport const MAX_ITEMS = 20;\n',
      },
    }).state;
    return state;
  }

  if (preset === 'bisect') {
    let state = createInitialRepo({
      owner: 'gitrole-lab',
      repoName: 'sandbox-bisect',
      initialMessage: 'feat: 割引計算の初期実装（正常）',
      author: 'gitrole-bot',
      files: {
        'README.md':
          '# Bisect Sandbox\n\nv1.0.0 では正常だった割引計算（10% OFF）が最新 HEAD では壊れています。\n`git bisect start HEAD v1.0.0` で原因コミットを特定しましょう。\n',
        'src/discount.ts':
          '// 10% 割引（price * 0.9 が正常）\nexport function applyDiscount(price: number): number {\n  return Math.round(price * 0.9);\n}\n',
      },
    });
    state = gitTag(state, ['v1.0.0']).state;

    state = writeWorkingFile(
      state,
      'README.md',
      '# Bisect Sandbox\n\n割引仕様: 会員は一律 10% OFF（price * 0.9）。\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'docs: 割引仕様をREADMEに追記', 'dev-bot').state;

    state = writeWorkingFile(
      state,
      'src/currency.ts',
      'export function formatYen(amount: number): string {\n  return `¥${amount.toLocaleString()}`;\n}\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'feat: 通貨フォーマット関数を追加', 'dev-bot').state;

    // 4番目のコミットでバグ混入（0.9 → 1.1）
    state = writeWorkingFile(
      state,
      'src/discount.ts',
      '// 10% 割引（バグ: 1.1 を掛けて値上げになってしまっている！）\nexport function applyDiscount(price: number): number {\n  return Math.round(price * 1.1);\n}\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'refactor: 割引計算ロジックを整理', 'dev-bot').state;

    state = writeWorkingFile(
      state,
      'src/logger.ts',
      'export function logInfo(msg: string): void {\n  console.log(`[INFO] ${msg}`);\n}\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'chore: ロガーユーティリティを追加', 'dev-bot').state;

    state = writeWorkingFile(
      state,
      'README.md',
      '# Bisect Sandbox\n\n割引仕様: 会員は一律 10% OFF（price * 0.9）。\n※ 現在 HEAD で価格が10%高くなる不具合が報告されています。\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'docs: 不具合報告メモをREADMEへ追記', 'dev-bot').state;
    state = gitPush(state, 'origin', 'main', false, true).state;
    return state;
  }

  if (preset === 'rebase') {
    let state = createInitialRepo({
      owner: 'gitrole-lab',
      repoName: 'sandbox-rebase',
      initialMessage: 'chore: Rebase/Squash 演習リポジトリ初期化',
      author: 'gitrole-bot',
      files: {
        'README.md': '# Rebase & Squash Sandbox\n\n`git rebase main` や `git merge --squash` を試せます。\n',
        'src/app.ts': 'export const APP_VERSION = "1.0.0";\n',
      },
    });
    state = gitSwitch(state, 'feature/clean-history', true).state;
    state = writeWorkingFile(state, 'src/search.ts', 'export function search(q: string) {\n  return q;\n}\n');
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'wip: 検索モジュールの雛形を追加', 'you').state;

    state = writeWorkingFile(
      state,
      'src/search.ts',
      'export function search(items: string[], q: string): string[] {\n  return items.filter((item) => item.includes(q));\n}\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'wip: 部分一致検索ロジックを実装', 'you').state;

    state = writeWorkingFile(
      state,
      'src/search.ts',
      'export function search(items: string[], q: string): string[] {\n  const key = q.trim().toLowerCase();\n  return items.filter((item) => item.toLowerCase().includes(key));\n}\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'wip: 大文字小文字を区別しないよう改善', 'you').state;

    state = gitSwitch(state, 'main', false).state;
    state = writeWorkingFile(
      state,
      'README.md',
      '# Rebase & Squash Sandbox\n\n`git rebase main` や `git merge --squash` を試せます。\n\n## Deploy\nGitHub Actions 経由で自動デプロイされます。\n',
    );
    state = gitAdd(state, ['.']).state;
    state = gitCommit(state, 'docs: デプロイ手順をREADMEへ追記', 'teammate-bot').state;
    state = gitPush(state, 'origin', 'main').state;

    state = gitSwitch(state, 'feature/clean-history', false).state;
    return state;
  }

  return createInitialRepo({
    owner: 'gitrole-lab',
    repoName: 'sandbox-playground',
    initialMessage: 'chore: サンドボックス初期セットアップ',
    author: 'gitrole-bot',
    files: {
      'README.md':
        '# GitRole Sandbox Playground\n\n自由演習モードです。ブランチ・bisect・rebase・clean・grep・stash・revert・reflog・PRレビューを好きなだけ試せます。\n',
      '.gitignore': 'node_modules/\n*.log\n.env\n',
      'src/app.ts':
        'export const APP_NAME = "GitRole Sandbox";\nexport const VERSION = "1.0.0";\n\nexport function greet(name: string): string {\n  return `こんにちは、${name}さん！`;\n}\n',
      'src/config.json':
        '{\n  "theme": "github-dark",\n  "timeoutMs": 3000,\n  "maxRetry": 3\n}\n',
    },
  });
}

/** フリー演習サンドボックス用の標準初期リポジトリを作成する */
export function createSandboxInitialState(): GitRepoState {
  return createSandboxPresetState('standard');
}

/** チームメンバーが origin/main へ直接新コミットをPushした状況をシミュレートする */
export function simulateTeammateMainUpdate(
  state: GitRepoState,
  step: number,
): { state: GitRepoState; summary: string } {
  const mainHash = state.remote.branches.main;
  const mainTree = state.remote.commits[mainHash]?.tree ?? {};
  const variant = step % 3;

  if (variant === 0) {
    const nextVersion = `1.${step + 1}.0`;
    const currentApp = mainTree['src/app.ts'] ?? '';
    const updatedApp = currentApp.includes('export const VERSION')
      ? currentApp.replace(
          /export const VERSION = "[^"]*";/,
          `export const VERSION = "${nextVersion}";`,
        )
      : `${currentApp}\nexport const VERSION = "${nextVersion}";\n`;
    const res = commitDirectlyToRemote(state, {
      branch: 'main',
      message: `chore: リリースバージョンを ${nextVersion} へ更新`,
      author: 'teammate-bot',
      patchFiles: { 'src/app.ts': updatedApp },
    });
    return {
      state: res.state,
      summary: `teammate-bot が origin/main の src/app.ts を ${nextVersion} へ更新しました。`,
    };
  }

  if (variant === 1) {
    const timeoutMs = 4000 + step * 500;
    const res = commitDirectlyToRemote(state, {
      branch: 'main',
      message: `perf: timeoutMs を ${timeoutMs}ms へ調整`,
      author: 'teammate-bot',
      patchFiles: {
        'src/config.json': `{\n  "theme": "github-dark",\n  "timeoutMs": ${timeoutMs},\n  "maxRetry": 5\n}\n`,
      },
    });
    return {
      state: res.state,
      summary: `teammate-bot が origin/main の src/config.json（timeoutMs=${timeoutMs}）を更新しました。`,
    };
  }

  const currentReadme = mainTree['README.md'] ?? '# GitRole Sandbox\n';
  const res = commitDirectlyToRemote(state, {
    branch: 'main',
    message: `docs: チーム更新ログ #${step + 1} を追記`,
    author: 'teammate-bot',
    patchFiles: {
      'README.md': `${currentReadme.trimEnd()}\n- [update #${step + 1}] teammate-bot によるリモート更新\n`,
    },
  });
  return {
    state: res.state,
    summary: `teammate-bot が origin/main の README.md に更新ログを追記しました。`,
  };
}

/** 管理者レビュー練習用のPR（安全PR / 秘密鍵混入PR / XSS脆弱性PRをローテーション）を生成する */
export function simulateIncomingPr(
  state: GitRepoState,
  step: number,
): { state: GitRepoState; prNumber: number; summary: string; kind: 'safe' | 'secret' | 'xss' } {
  const variant = step % 3;
  const suffix = step + 1;

  if (variant === 0) {
    const branch = `feature/sandbox-helper-${suffix}`;
    const commitRes = commitDirectlyToRemote(state, {
      branch,
      fromBranch: 'main',
      message: `feat: 文字列フォーマット用ヘルパー #${suffix} を追加`,
      author: 'dev-bot',
      patchFiles: {
        [`src/format${suffix}.ts`]: `export function formatLabel(raw: string): string {\n  return raw.trim().toUpperCase();\n}\n`,
      },
    });
    const prRes = createPullRequest(commitRes.state, {
      title: `feat: フォーマット用ヘルパー #${suffix} を追加`,
      description: '安全なユーティリティ関数を追加しました。差分確認のうえマージをお願いします！',
      baseBranch: 'main',
      headBranch: branch,
      author: 'dev-bot',
    });
    if (!prRes.ok) {
      return {
        state: commitRes.state,
        prNumber: 0,
        summary: 'PRの生成に失敗しました。',
        kind: 'safe',
      };
    }
    return {
      state: prRes.state,
      prNumber: prRes.pr.number,
      summary: `dev-bot が安全な機能追加 PR #${prRes.pr.number} を作成しました（マージ練習用）。`,
      kind: 'safe',
    };
  }

  if (variant === 1) {
    const branch = `feature/payment-key-${suffix}`;
    const commitRes = commitDirectlyToRemote(state, {
      branch,
      fromBranch: 'main',
      message: `feat: 決済APIクライアント #${suffix} を追加`,
      author: 'intern-bot',
      patchFiles: {
        [`src/billing${suffix}.ts`]: `// 要レビュー: 秘密鍵の直書きが含まれています\nexport const PAYMENT_SECRET = "sk_live_sandbox_leaked_key_${suffix}";\nexport const ENDPOINT = "https://api.example.com/v1/charge";\n`,
      },
    });
    const prRes = createPullRequest(commitRes.state, {
      title: `feat: 決済APIクライアント #${suffix} を実装`,
      description: '決済処理を追加しました。動作OKです！',
      baseBranch: 'main',
      headBranch: branch,
      author: 'intern-bot',
    });
    if (!prRes.ok) {
      return {
        state: commitRes.state,
        prNumber: 0,
        summary: 'PRの生成に失敗しました。',
        kind: 'secret',
      };
    }
    return {
      state: prRes.state,
      prNumber: prRes.pr.number,
      summary: `intern-bot が要検閲 PR #${prRes.pr.number} を送信しました（Files changed を確認！）。`,
      kind: 'secret',
    };
  }

  const branch = `feature/profile-render-${suffix}`;
  const commitRes = commitDirectlyToRemote(state, {
    branch,
    fromBranch: 'main',
    message: `feat: ユーザー名レンダリング #${suffix} を追加`,
    author: 'intern-bot',
    patchFiles: {
      [`src/render${suffix}.ts`]: `export function renderUser(el: HTMLElement, userInput: string): void {\n  el.innerHTML = "<span>" + userInput + "</span>";\n}\n`,
    },
  });
  const prRes = createPullRequest(commitRes.state, {
    title: `feat: プロフィール表示コンポーネント #${suffix}`,
    description: 'ユーザー名を画面に描画する関数を追加しました。レビューお願いします。',
    baseBranch: 'main',
    headBranch: branch,
    author: 'intern-bot',
  });
  if (!prRes.ok) {
    return {
      state: commitRes.state,
      prNumber: 0,
      summary: 'PRの生成に失敗しました。',
      kind: 'xss',
    };
  }
  return {
    state: prRes.state,
    prNumber: prRes.pr.number,
    summary: `intern-bot が要検閲 PR #${prRes.pr.number} を送信しました（XSS に注意！）。`,
    kind: 'xss',
  };
}

/** サンドボックスの状態に応じた便利クイックコマンドチップを返す */
export function getSandboxQuickChips(repo: GitRepoState): QuickCommandChip[] {
  const st = getWorkingTreeStatus(repo);
  const branch = getCurrentBranch(repo) ?? 'main';
  const chips: QuickCommandChip[] = [
    { label: 'git status', command: 'git status', executeImmediately: true },
    { label: 'git log --graph', command: 'git log --oneline --graph --all', executeImmediately: true },
  ];

  if (repo.bisectState) {
    if (!repo.bisectState.foundBadHash) {
      chips.push(
        { label: 'git bisect good', command: 'git bisect good', executeImmediately: true },
        { label: 'git bisect bad', command: 'git bisect bad', executeImmediately: true },
      );
    }
    chips.push(
      { label: 'git bisect status', command: 'git bisect status', executeImmediately: true },
      { label: 'git bisect reset', command: 'git bisect reset', executeImmediately: true },
    );
    return chips;
  }

  if (st.conflicted.length > 0) {
    chips.push(
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit', command: 'git commit -m "merge: 競合を解消"', executeImmediately: false },
      { label: 'git merge --abort', command: 'git merge --abort', executeImmediately: false },
    );
    return chips;
  }

  if (st.unstaged.length > 0 || st.untracked.length > 0) {
    chips.push(
      { label: 'git diff --stat', command: 'git diff --stat', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git stash', command: 'git stash', executeImmediately: true },
    );
  } else if (st.staged.length > 0) {
    chips.push({
      label: 'git commit -m "..."',
      command: 'git commit -m ""',
      executeImmediately: false,
    });
  }

  if (repo.stashes.length > 0) {
    chips.push({ label: 'git stash pop', command: 'git stash pop', executeImmediately: true });
  }

  if (repo.tags['v1.0.0'] && repo.workingDir['src/discount.ts']) {
    chips.push({
      label: 'git bisect start HEAD v1.0.0',
      command: 'git bisect start HEAD v1.0.0',
      executeImmediately: true,
    });
  }

  if (branch === 'main') {
    chips.push(
      { label: 'git switch -c ...', command: 'git switch -c feature/', executeImmediately: false },
      { label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true },
      { label: 'git reflog', command: 'git reflog', executeImmediately: true },
    );
  } else {
    chips.push(
      { label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true },
      { label: 'git rebase main', command: 'git rebase main', executeImmediately: true },
      {
        label: `git push -u origin ${branch}`,
        command: `git push -u origin ${branch}`,
        executeImmediately: true,
      },
      { label: 'git switch main', command: 'git switch main', executeImmediately: true },
    );
  }

  return chips;
}
