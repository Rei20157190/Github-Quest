import { describe, expect, it } from 'vitest';
import {
  checkPullRequestMergeable,
  commitDirectlyToRemote,
  createInitialRepo,
  createPullRequest,
  executeCommand,
  getCurrentBranch,
  getHeadCommitHash,
  getPullRequestDiff,
  getWorkingTreeStatus,
  hasConflictMarkers,
  mergePullRequest,
  tokenizeCommand,
  writeWorkingFile,
} from './index.ts';

describe('コマンドパーサー', () => {
  it('ダブルクォート・シングルクォート内のスペースと日本語を正しく分割できる', () => {
    expect(tokenizeCommand('git commit -m "feat: ユーザー画面を追加"')).toEqual([
      'git',
      'commit',
      '-m',
      'feat: ユーザー画面を追加',
    ]);
    expect(tokenizeCommand("git commit -m 'fix: ボタン色修正'")).toEqual([
      'git',
      'commit',
      '-m',
      'fix: ボタン色修正',
    ]);
  });

  it('未定義のGitサブコマンドに対して日本語のtypoヒントを返す', () => {
    const repo = createInitialRepo({ repoName: 'demo', files: { 'a.txt': 'hello\n' } });
    const res = executeCommand(repo, 'git comit -m "test"');
    expect(res.exitCode).toBe(1);
    expect(res.lines.some((l) => l.text.includes('git commit'))).toBe(true);
  });
});

describe('インメモリDAG Gitエンジン', () => {
  it('ファイル編集 → git add → git commit の基本フローが正しくDAGを更新する', () => {
    let repo = createInitialRepo({
      repoName: 'hello-git',
      files: { 'README.md': '# 初期タイトル\n' },
    });
    const initialHash = getHeadCommitHash(repo);

    repo = writeWorkingFile(repo, 'README.md', '# 更新後タイトル\nこんにちは\n');
    expect(getWorkingTreeStatus(repo).unstaged).toHaveLength(1);

    const addRes = executeCommand(repo, 'git add README.md');
    expect(addRes.exitCode).toBe(0);
    repo = addRes.state;
    expect(getWorkingTreeStatus(repo).staged).toHaveLength(1);

    const diffRes = executeCommand(repo, 'git diff --staged');
    expect(diffRes.lines.some((l) => l.text === '+こんにちは')).toBe(true);

    const commitRes = executeCommand(repo, 'git commit -m "docs: READMEを更新"');
    expect(commitRes.exitCode).toBe(0);
    repo = commitRes.state;

    const nextHash = getHeadCommitHash(repo);
    expect(nextHash).not.toBe(initialHash);
    expect(repo.commits[nextHash].parents).toEqual([initialHash]);
    expect(getWorkingTreeStatus(repo).isClean).toBe(true);
  });

  it('ブランチ作成・切替・Fast-Forwardマージが正しく動作する', () => {
    let repo = createInitialRepo({
      repoName: 'branch-demo',
      files: { 'app.ts': 'export const x = 1;\n' },
    });

    repo = executeCommand(repo, 'git switch -c feature/x').state;
    expect(getCurrentBranch(repo)).toBe('feature/x');

    repo = writeWorkingFile(repo, 'app.ts', 'export const x = 2;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: xを2に更新"').state;
    const featureTip = getHeadCommitHash(repo);

    repo = executeCommand(repo, 'git switch main').state;
    expect(repo.workingDir['app.ts']).toBe('export const x = 1;\n');

    const mergeRes = executeCommand(repo, 'git merge feature/x');
    expect(mergeRes.exitCode).toBe(0);
    expect(mergeRes.lines.some((l) => l.text === 'Fast-forward')).toBe(true);
    expect(mergeRes.state.branches['main']).toBe(featureTip);
    expect(mergeRes.state.workingDir['app.ts']).toBe('export const x = 2;\n');
  });

  it('同一行の競合変更を3-wayマージするとコンフリクトが発生し、解消後に2親マージコミットが作られる', () => {
    let repo = createInitialRepo({
      repoName: 'conflict-demo',
      files: {
        'release.ts': 'export const A = 1;\nexport const NOTE = "base";\nexport const B = 2;\n',
      },
    });

    // 作業ブランチで NOTE を変更
    repo = executeCommand(repo, 'git switch -c feature/note').state;
    repo = writeWorkingFile(
      repo,
      'release.ts',
      'export const A = 1;\nexport const NOTE = "ours";\nexport const B = 2;\n',
    );
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "docs: ours側を更新"').state;

    // リモート main を別メンバーが同じ行を更新
    repo = commitDirectlyToRemote(repo, {
      branch: 'main',
      author: 'teammate-ken',
      message: 'docs: theirs側を更新',
      patchFiles: {
        'release.ts': 'export const A = 1;\nexport const NOTE = "theirs";\nexport const B = 2;\n',
      },
    }).state;

    // git pull origin main でコンフリクト発生
    const pullRes = executeCommand(repo, 'git pull origin main');
    expect(pullRes.exitCode).toBe(1);
    expect(pullRes.meta?.hadConflict).toBe(true);
    repo = pullRes.state;
    expect(repo.mergeState?.conflictedFiles).toEqual(['release.ts']);
    expect(hasConflictMarkers(repo.workingDir['release.ts'])).toBe(true);

    // マーカーが残ったまま git add は拒否される
    const blockedAdd = executeCommand(repo, 'git add release.ts');
    expect(blockedAdd.exitCode).toBe(1);

    // エディタで解消して保存 → add → commit
    repo = writeWorkingFile(
      repo,
      'release.ts',
      'export const A = 1;\nexport const NOTE = "ours + theirs";\nexport const B = 2;\n',
    );
    const okAdd = executeCommand(repo, 'git add release.ts');
    expect(okAdd.exitCode).toBe(0);
    repo = okAdd.state;

    const commitRes = executeCommand(repo, 'git commit -m "merge: 競合を解消"');
    expect(commitRes.exitCode).toBe(0);
    repo = commitRes.state;
    expect(repo.mergeState).toBeNull();
    const mergeHash = getHeadCommitHash(repo);
    expect(repo.commits[mergeHash].parents).toHaveLength(2);
  });

  it('Push → PR作成 → Diff算出 → PRマージまでの一連のリモート操作が整合する', () => {
    let repo = createInitialRepo({
      repoName: 'pr-demo',
      files: { 'api.ts': 'export const PATH = "/users";\n' },
    });

    repo = executeCommand(repo, 'git switch -c feature/v1').state;
    repo = writeWorkingFile(repo, 'api.ts', 'export const PATH = "/api/v1/users";\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: v1エンドポイントへ更新"').state;
    const pushRes = executeCommand(repo, 'git push -u origin feature/v1');
    expect(pushRes.exitCode).toBe(0);
    repo = pushRes.state;

    const prRes = createPullRequest(repo, {
      title: 'feat: v1対応',
      description: 'パスを変更しました',
      baseBranch: 'main',
      headBranch: 'feature/v1',
      author: 'you',
    });
    expect(prRes.ok).toBe(true);
    if (!prRes.ok) return;
    repo = prRes.state;

    const diffs = getPullRequestDiff(repo, prRes.pr.number);
    expect(diffs).toHaveLength(1);
    expect(diffs[0].filePath).toBe('api.ts');
    expect(diffs[0].additions).toBe(1);
    expect(diffs[0].deletions).toBe(1);
    expect(checkPullRequestMergeable(repo, prRes.pr.number).mergeable).toBe(true);

    const mergeRes = mergePullRequest(repo, prRes.pr.number, 'reviewer-bot');
    expect(mergeRes.ok).toBe(true);
    if (!mergeRes.ok) return;
    const remoteMain = mergeRes.state.remote.commits[mergeRes.state.remote.branches['main']];
    expect(remoteMain.tree['api.ts']).toContain('/api/v1/users');
  });
});
