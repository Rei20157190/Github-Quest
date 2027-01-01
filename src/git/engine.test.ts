import { describe, expect, it } from 'vitest';
import {
  checkPullRequestMergeable,
  closePullRequest,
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
  reopenPullRequest,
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

  it('ブランチ作成・切替・Fast-Forwardマージ・ブランチ削除(-d)が正しく動作する', () => {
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
    repo = mergeRes.state;
    expect(repo.branches['main']).toBe(featureTip);

    const delRes = executeCommand(repo, 'git branch -d feature/x');
    expect(delRes.exitCode).toBe(0);
    expect(delRes.state.branches['feature/x']).toBeUndefined();
    expect(delRes.state.deletedBranches).toContain('feature/x');
  });

  it('同一行の競合変更を3-wayマージするとコンフリクトが発生し、解消後に2親マージコミットが作られる', () => {
    let repo = createInitialRepo({
      repoName: 'conflict-demo',
      files: {
        'release.ts': 'export const A = 1;\nexport const NOTE = "base";\nexport const B = 2;\n',
      },
    });

    repo = executeCommand(repo, 'git switch -c feature/note').state;
    repo = writeWorkingFile(
      repo,
      'release.ts',
      'export const A = 1;\nexport const NOTE = "ours";\nexport const B = 2;\n',
    );
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "docs: ours側を更新"').state;

    repo = commitDirectlyToRemote(repo, {
      branch: 'main',
      author: 'teammate-ken',
      message: 'docs: theirs側を更新',
      patchFiles: {
        'release.ts': 'export const A = 1;\nexport const NOTE = "theirs";\nexport const B = 2;\n',
      },
    }).state;

    const pullRes = executeCommand(repo, 'git pull origin main');
    expect(pullRes.exitCode).toBe(1);
    expect(pullRes.meta?.hadConflict).toBe(true);
    repo = pullRes.state;
    expect(repo.mergeState?.conflictedFiles).toEqual(['release.ts']);
    expect(hasConflictMarkers(repo.workingDir['release.ts'])).toBe(true);

    const blockedAdd = executeCommand(repo, 'git add release.ts');
    expect(blockedAdd.exitCode).toBe(1);

    repo = writeWorkingFile(
      repo,
      'release.ts',
      'export const A = 1;\nexport const NOTE = "ours + theirs";\nexport const B = 2;\n',
    );
    repo = executeCommand(repo, 'git add release.ts').state;

    const commitRes = executeCommand(repo, 'git commit -m "merge: 競合を解消"');
    expect(commitRes.exitCode).toBe(0);
    repo = commitRes.state;
    expect(repo.mergeState).toBeNull();
    const mergeHash = getHeadCommitHash(repo);
    expect(repo.commits[mergeHash].parents).toHaveLength(2);
  });

  it('git stash で作業中の変更を退避し、別ブランチ作業後に git stash pop で復元できる', () => {
    let repo = createInitialRepo({
      repoName: 'stash-demo',
      files: { 'memo.md': '# Base\n', 'app.ts': 'export const v = 1;\n' },
    });
    repo = writeWorkingFile(repo, 'memo.md', '# Base\nWIPメモ\n');
    expect(getWorkingTreeStatus(repo).isClean).toBe(false);

    const stashRes = executeCommand(repo, 'git stash');
    expect(stashRes.exitCode).toBe(0);
    repo = stashRes.state;
    expect(repo.stashes).toHaveLength(1);
    expect(repo.stashUsedCount).toBe(1);
    expect(getWorkingTreeStatus(repo).isClean).toBe(true);
    expect(repo.workingDir['memo.md']).toBe('# Base\n');

    const popRes = executeCommand(repo, 'git stash pop');
    expect(popRes.exitCode).toBe(0);
    repo = popRes.state;
    expect(repo.stashes).toHaveLength(0);
    expect(repo.workingDir['memo.md']).toContain('WIPメモ');
  });

  it('git tag 作成・単体Push・--tags Push および git cherry-pick が動作する', () => {
    let repo = createInitialRepo({
      repoName: 'tag-demo',
      files: { 'version.ts': 'export const V = "1.0.0";\n' },
    });

    repo = executeCommand(repo, 'git switch -c exp').state;
    repo = writeWorkingFile(repo, 'version.ts', 'export const V = "2.0.0";\n');
    repo = executeCommand(repo, 'git add .').state;
    const cRes = executeCommand(repo, 'git commit -m "chore: v2.0.0"');
    const expHash = cRes.meta!.commitHash!;
    repo = cRes.state;

    repo = executeCommand(repo, 'git switch main').state;
    const cpRes = executeCommand(repo, `git cherry-pick ${expHash.slice(0, 7)}`);
    expect(cpRes.exitCode).toBe(0);
    repo = cpRes.state;
    expect(repo.workingDir['version.ts']).toContain('2.0.0');

    const tagRes = executeCommand(repo, 'git tag v2.0.0');
    expect(tagRes.exitCode).toBe(0);
    repo = tagRes.state;
    expect(repo.tags['v2.0.0']).toBe(getHeadCommitHash(repo));

    const pushTagRes = executeCommand(repo, 'git push origin v2.0.0');
    expect(pushTagRes.exitCode).toBe(0);
    repo = pushTagRes.state;
    expect(repo.remote.tags['v2.0.0']).toBe(getHeadCommitHash(repo));
  });

  it('Push → PR作成 → Diff算出 → Close/Reopen → マージまでの一連のリモート操作が整合する', () => {
    let repo = createInitialRepo({
      repoName: 'pr-demo',
      files: { 'api.ts': 'export const PATH = "/users";\n' },
    });

    repo = executeCommand(repo, 'git switch -c feature/v1').state;
    repo = writeWorkingFile(repo, 'api.ts', 'export const PATH = "/api/v1/users";\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: v1エンドポイントへ更新"').state;
    repo = executeCommand(repo, 'git push -u origin feature/v1').state;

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
    expect(checkPullRequestMergeable(repo, prRes.pr.number).mergeable).toBe(true);

    // Close → Reopen → Merge
    const closed = closePullRequest(repo, prRes.pr.number, 'you', '管理者');
    expect(closed.ok).toBe(true);
    if (!closed.ok) return;
    expect(closed.pr.status).toBe('closed');

    const reopened = reopenPullRequest(closed.state, prRes.pr.number, 'you', '管理者');
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;
    expect(reopened.pr.status).toBe('open');

    const mergeRes = mergePullRequest(reopened.state, prRes.pr.number, 'reviewer-bot');
    expect(mergeRes.ok).toBe(true);
    if (!mergeRes.ok) return;
    const remoteMain = mergeRes.state.remote.commits[mergeRes.state.remote.branches['main']];
    expect(remoteMain.tree['api.ts']).toContain('/api/v1/users');
  });
});
