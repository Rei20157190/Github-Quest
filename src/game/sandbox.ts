import type { QuickCommandChip } from '../components/TerminalPanel.tsx';
import {
  commitDirectlyToRemote,
  createInitialRepo,
  createPullRequest,
  getCurrentBranch,
  getWorkingTreeStatus,
  type GitRepoState,
} from '../git/index.ts';

export const SANDBOX_STORAGE_KEY = 'sandbox-playground';

/** フリー演習サンドボックス用の初期リポジトリを作成する */
export function createSandboxInitialState(): GitRepoState {
  return createInitialRepo({
    owner: 'gitrole-lab',
    repoName: 'sandbox-playground',
    initialMessage: 'chore: サンドボックス初期セットアップ',
    author: 'gitrole-bot',
    files: {
      'README.md':
        '# GitRole Sandbox Playground\n\n自由演習モードです。ブランチ・rebase・stash・revert・reflog・PRレビューを好きなだけ試せます。\n',
      '.gitignore': 'node_modules/\n*.log\n.env\n',
      'src/app.ts':
        'export const APP_NAME = "GitRole Sandbox";\nexport const VERSION = "1.0.0";\n\nexport function greet(name: string): string {\n  return `こんにちは、${name}さん！`;\n}\n',
      'src/config.json':
        '{\n  "theme": "github-dark",\n  "timeoutMs": 3000,\n  "maxRetry": 3\n}\n',
    },
  });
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
      { label: 'git diff', command: 'git diff', executeImmediately: true },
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

  if (branch === 'main') {
    chips.push(
      { label: 'git switch -c ...', command: 'git switch -c feature/', executeImmediately: false },
      { label: 'git pull origin main', command: 'git pull origin main', executeImmediately: true },
      { label: 'git reflog', command: 'git reflog', executeImmediately: true },
    );
  } else {
    chips.push(
      { label: `git push -u origin ${branch}`, command: `git push -u origin ${branch}`, executeImmediately: true },
      { label: 'git rebase main', command: 'git rebase main', executeImmediately: true },
      { label: 'git switch main', command: 'git switch main', executeImmediately: true },
    );
  }

  return chips;
}
