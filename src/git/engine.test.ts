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
  resolveRef,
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

describe('インメモリDAG Gitエンジン（基本・ブランチ・マージ・PR）', () => {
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

  it('同一行の競合変更を3-wayマージするとコンフリクトが発生し、--abort や解消コミットが機能する', () => {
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

    // まず --abort で安全にマージ開始前へ戻せることを検証
    const abortRes = executeCommand(repo, 'git merge --abort');
    expect(abortRes.exitCode).toBe(0);
    expect(abortRes.state.mergeState).toBeNull();
    expect(abortRes.state.workingDir['release.ts']).toContain('"ours"');

    // 再度 pull してコンフリクトを起こし、解消→コミット
    repo = executeCommand(abortRes.state, 'git pull origin main').state;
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

  it('git stash で作業中の変更を退避し、git stash pop で復元できる', () => {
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

    const popRes = executeCommand(repo, 'git stash pop');
    expect(popRes.exitCode).toBe(0);
    repo = popRes.state;
    expect(repo.stashes).toHaveLength(0);
    expect(repo.workingDir['memo.md']).toContain('WIPメモ');
  });

  it('git tag 作成・Push・git cherry-pick が動作する', () => {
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

  it('PR作成・Diff算出・Close/Reopen・通常マージ＆Squash and merge が整合する', () => {
    let repo = createInitialRepo({
      repoName: 'pr-demo',
      files: { 'api.ts': 'export const PATH = "/users";\n' },
    });

    repo = executeCommand(repo, 'git switch -c feature/v1').state;
    repo = writeWorkingFile(repo, 'api.ts', 'export const PATH = "/api/v1/users";\n');
    repo = executeCommand(repo, 'git commit -am "feat: v1エンドポイントへ更新"').state;
    repo = writeWorkingFile(repo, 'extra.ts', 'export const OK = true;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: extra追加"').state;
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

    expect(getPullRequestDiff(repo, prRes.pr.number)).toHaveLength(2);
    expect(checkPullRequestMergeable(repo, prRes.pr.number).mergeable).toBe(true);

    // Close → Reopen → Squash and merge（単一親コミットになることを検証）
    const closed = closePullRequest(repo, prRes.pr.number, 'you', '管理者');
    expect(closed.ok).toBe(true);
    if (!closed.ok) return;
    expect(closed.pr.status).toBe('closed');

    const reopened = reopenPullRequest(closed.state, prRes.pr.number, 'you', '管理者');
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;

    const mergeRes = mergePullRequest(reopened.state, prRes.pr.number, 'reviewer-bot', '管理者', 'squash');
    expect(mergeRes.ok).toBe(true);
    if (!mergeRes.ok) return;
    const remoteMain = mergeRes.state.remote.commits[mergeRes.state.remote.branches['main']];
    expect(remoteMain.parents).toHaveLength(1);
    expect(remoteMain.tree['api.ts']).toContain('/api/v1/users');
    expect(remoteMain.tree['extra.ts']).toContain('OK = true');
  });
});

describe('高度なGitエンジン機能（.gitignore / amend / reset / revert / reflog / rebase / blame / show / mv / rm）', () => {
  it('.gitignore に一致する未追跡ファイルは status と git add . から自動除外される', () => {
    let repo = createInitialRepo({
      repoName: 'ignore-demo',
      files: { '.gitignore': '*.log\n.env\ndist/\n', 'index.ts': 'export const a = 1;\n' },
    });
    repo = writeWorkingFile(repo, 'debug.log', 'noise');
    repo = writeWorkingFile(repo, '.env', 'SECRET=123');
    repo = writeWorkingFile(repo, 'dist/bundle.js', 'compiled');
    repo = writeWorkingFile(repo, 'app.ts', 'export const b = 2;\n');

    const st = getWorkingTreeStatus(repo);
    expect(st.ignored.sort()).toEqual(['.env', 'debug.log', 'dist/bundle.js']);
    expect(st.untracked).toEqual(['app.ts']);

    repo = executeCommand(repo, 'git add .').state;
    const afterAdd = getWorkingTreeStatus(repo);
    expect(afterAdd.staged.map((s) => s.path)).toEqual(['app.ts']);
  });

  it('git commit --amend と git commit -am が正しく直前コミットを修正・一括記録する', () => {
    let repo = createInitialRepo({
      repoName: 'amend-demo',
      files: { 'a.ts': 'export const a = 1;\n' },
    });
    const rootHash = getHeadCommitHash(repo);

    repo = writeWorkingFile(repo, 'a.ts', 'export const a = 2;\n');
    repo = executeCommand(repo, 'git commit -am "feat: タイホ"').state;
    const firstHash = getHeadCommitHash(repo);
    expect(repo.commits[firstHash].parents).toEqual([rootHash]);

    repo = writeWorkingFile(repo, 'b.ts', 'export const b = 3;\n');
    repo = executeCommand(repo, 'git add b.ts').state;
    const amendRes = executeCommand(repo, 'git commit --amend -m "feat: 正しいメッセージ"');
    expect(amendRes.exitCode).toBe(0);
    expect(amendRes.meta?.amended).toBe(true);
    repo = amendRes.state;

    const amendedHash = getHeadCommitHash(repo);
    expect(amendedHash).not.toBe(firstHash);
    expect(repo.commits[amendedHash].parents).toEqual([rootHash]);
    expect(repo.commits[amendedHash].message).toBe('feat: 正しいメッセージ');
    expect(repo.commits[amendedHash].tree['b.ts']).toBe('export const b = 3;\n');
  });

  it('HEAD~N / HEAD^ / HEAD@{N} の参照解決・reset(--soft/--hard)・reflog救出が機能する', () => {
    let repo = createInitialRepo({
      repoName: 'reset-demo',
      files: { 'a.ts': 'v1\n' },
    });
    const h0 = getHeadCommitHash(repo);

    repo = writeWorkingFile(repo, 'a.ts', 'v2\n');
    repo = executeCommand(repo, 'git commit -am "c1: v2"').state;
    const h1 = getHeadCommitHash(repo);

    repo = writeWorkingFile(repo, 'secret.ts', 'precious\n');
    repo = executeCommand(repo, 'git add secret.ts').state;
    repo = executeCommand(repo, 'git commit -m "c2: precious"').state;
    const h2 = getHeadCommitHash(repo);

    expect(resolveRef(repo, 'HEAD~1')).toBe(h1);
    expect(resolveRef(repo, 'HEAD~2')).toBe(h0);
    expect(resolveRef(repo, 'HEAD^')).toBe(h1);

    // --soft はステージングと作業ファイルを残したまま1つ戻る
    const soft = executeCommand(repo, 'git reset --soft HEAD~1');
    expect(soft.exitCode).toBe(0);
    expect(getHeadCommitHash(soft.state)).toBe(h1);
    expect(getWorkingTreeStatus(soft.state).staged.map((s) => s.path)).toContain('secret.ts');

    // --hard で戻した後も git reflog（HEAD@{1}）から消えた h2 を完全救出できる
    const hard = executeCommand(repo, 'git reset --hard HEAD~1');
    expect(hard.exitCode).toBe(0);
    expect(hard.state.workingDir['secret.ts']).toBeUndefined();

    const reflogOut = executeCommand(hard.state, 'git reflog');
    expect(reflogOut.exitCode).toBe(0);
    expect(reflogOut.lines.some((l) => l.text.includes('HEAD@{1}'))).toBe(true);
    expect(resolveRef(hard.state, 'HEAD@{1}')).toBe(h2);

    const rescue = executeCommand(hard.state, 'git reset --hard HEAD@{1}');
    expect(rescue.exitCode).toBe(0);
    expect(getHeadCommitHash(rescue.state)).toBe(h2);
    expect(rescue.state.workingDir['secret.ts']).toBe('precious\n');
  });

  it('git revert が履歴を消さずに直前コミットを打ち消す新コミットを追加する', () => {
    let repo = createInitialRepo({
      repoName: 'revert-demo',
      files: { 'retry.ts': 'export const MAX_RETRY = 3;\n' },
    });
    repo = writeWorkingFile(repo, 'retry.ts', 'export const MAX_RETRY = 9999;\n');
    repo = executeCommand(repo, 'git commit -am "perf: 無限リトライ事故"').state;
    const buggyHash = getHeadCommitHash(repo);

    const revRes = executeCommand(repo, 'git revert HEAD');
    expect(revRes.exitCode).toBe(0);
    repo = revRes.state;
    const headHash = getHeadCommitHash(repo);
    expect(repo.commits[headHash].parents).toEqual([buggyHash]);
    expect(repo.commits[headHash].message).toContain('Revert');
    expect(repo.workingDir['retry.ts']).toBe('export const MAX_RETRY = 3;\n');
  });

  it('git rebase が分岐ブランチのコミット群を最新ベースの先端へ直線状に付け替える', () => {
    let repo = createInitialRepo({
      repoName: 'rebase-demo',
      files: { 'base.ts': 'base\n' },
    });
    repo = executeCommand(repo, 'git switch -c feat/a').state;
    repo = writeWorkingFile(repo, 'a.ts', 'feature a\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: add a"').state;

    repo = executeCommand(repo, 'git switch main').state;
    repo = writeWorkingFile(repo, 'b.ts', 'main b\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: add b"').state;
    const mainTip = getHeadCommitHash(repo);

    repo = executeCommand(repo, 'git switch feat/a').state;
    const rbRes = executeCommand(repo, 'git rebase main');
    expect(rbRes.exitCode).toBe(0);
    repo = rbRes.state;

    const rebasedTip = getHeadCommitHash(repo);
    expect(repo.commits[rebasedTip].parents).toEqual([mainTip]);
    expect(repo.workingDir['a.ts']).toBe('feature a\n');
    expect(repo.workingDir['b.ts']).toBe('main b\n');
  });

  it('git mv / git rm(--cached) / git show / git blame / git diff refA refB / git log --stat が動作する', () => {
    let repo = createInitialRepo({
      repoName: 'ops-demo',
      author: 'alice',
      files: { 'old.ts': 'line1\nline2\n', 'junk.log': 'tmp\n' },
    });
    const h0 = getHeadCommitHash(repo);

    repo = writeWorkingFile(repo, 'old.ts', 'line1\nline2-edited\n');
    repo = executeCommand(repo, 'git commit -am "fix: line2修正"', 'bob').state;

    const blameRes = executeCommand(repo, 'git blame old.ts');
    expect(blameRes.exitCode).toBe(0);
    expect(blameRes.lines.some((l) => l.text.includes('alice') && l.text.includes('line1'))).toBe(true);
    expect(blameRes.lines.some((l) => l.text.includes('bob') && l.text.includes('line2-edited'))).toBe(true);

    const showRes = executeCommand(repo, 'git show HEAD');
    expect(showRes.exitCode).toBe(0);
    expect(showRes.lines.some((l) => l.text.includes('+line2-edited'))).toBe(true);

    const diffRefs = executeCommand(repo, `git diff ${h0.slice(0, 7)} HEAD`);
    expect(diffRefs.exitCode).toBe(0);
    expect(diffRefs.lines.some((l) => l.text.includes('+line2-edited'))).toBe(true);

    const logStat = executeCommand(repo, 'git log --stat -n 1');
    expect(logStat.exitCode).toBe(0);
    expect(logStat.lines.some((l) => l.text.includes('old.ts'))).toBe(true);

    const mvRes = executeCommand(repo, 'git mv old.ts renamed.ts');
    expect(mvRes.exitCode).toBe(0);
    repo = mvRes.state;
    expect(repo.workingDir['renamed.ts']).toBe('line1\nline2-edited\n');
    expect(repo.workingDir['old.ts']).toBeUndefined();

    // --cached は作業ファイルを残しつつステージから削除する
    const rmCached = executeCommand(repo, 'git rm --cached junk.log');
    expect(rmCached.exitCode).toBe(0);
    repo = rmCached.state;
    expect(repo.workingDir['junk.log']).toBe('tmp\n');
    expect(repo.index['junk.log']).toBeUndefined();
  });
});
