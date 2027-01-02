import { describe, expect, it } from 'vitest';
import {
  checkPullRequestMergeable,
  closeIssue,
  closePullRequest,
  commentOnIssue,
  commitDirectlyToRemote,
  createInitialRepo,
  createIssue,
  createPullRequest,
  executeCommand,
  extractClosingIssueNumbers,
  getCurrentBranch,
  getHeadCommitHash,
  getPullRequestDiff,
  getWorkingTreeStatus,
  hasConflictMarkers,
  mergePullRequest,
  reopenIssue,
  reopenPullRequest,
  resolveRef,
  shortHash,
  toggleIssueAssignee,
  toggleIssueLabel,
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

describe('v4拡張Gitエンジン機能（bisect / clean / grep / branch -m,-D / switch -,--detach / merge --squash,--no-ff / pull --rebase / push --force-with-lease,--delete）', () => {
  it('git bisect start / bad / good / status / reset で7コミットから原因コミットを二分探索で特定できる', () => {
    let repo = createInitialRepo({
      repoName: 'bisect-test',
      files: { 'calc.ts': 'export const rate = 1.1;\n' },
    });
    repo = executeCommand(repo, 'git tag v1.0.0').state;

    // 2〜3番目は正常コミット
    repo = writeWorkingFile(repo, 'a.txt', 'a\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "c2: ok"').state;

    repo = writeWorkingFile(repo, 'b.txt', 'b\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "c3: ok"').state;

    // 4番目でバグ混入
    repo = writeWorkingFile(repo, 'calc.ts', 'export const rate = 0.1;\n');
    repo = executeCommand(repo, 'git add .').state;
    const culpritRes = executeCommand(repo, 'git commit -m "c4: bug introduced"');
    const culpritHash = culpritRes.meta!.commitHash!;
    repo = culpritRes.state;

    // 5〜7番目は別の正常変更（バグ状態を引き継ぐ）
    for (let i = 5; i <= 7; i++) {
      repo = writeWorkingFile(repo, `extra${i}.txt`, `v${i}\n`);
      repo = executeCommand(repo, 'git add .').state;
      repo = executeCommand(repo, `git commit -m "c${i}: extra"`).state;
    }

    const startRes = executeCommand(repo, 'git bisect start HEAD v1.0.0');
    expect(startRes.exitCode).toBe(0);
    repo = startRes.state;
    expect(repo.bisectState).not.toBeNull();

    const statusRes = executeCommand(repo, 'git bisect status');
    expect(statusRes.exitCode).toBe(0);

    // 二分探索ループ（最大5回以内で必ず原因特定できる）
    for (let step = 0; step < 5 && !repo.bisectState?.foundBadHash; step++) {
      const isBuggy = (repo.workingDir['calc.ts'] ?? '').includes('0.1');
      const next = executeCommand(repo, isBuggy ? 'git bisect bad' : 'git bisect good');
      expect(next.exitCode).toBe(0);
      repo = next.state;
    }

    expect(repo.bisectState?.foundBadHash).toBe(culpritHash);
    expect(repo.bisectFoundHashes).toContain(culpritHash);

    const resetRes = executeCommand(repo, 'git bisect reset');
    expect(resetRes.exitCode).toBe(0);
    repo = resetRes.state;
    expect(repo.bisectState).toBeNull();
    expect(getCurrentBranch(repo)).toBe('main');
  });

  it('git clean -n はドライラン表示のみで削除せず、git clean -f は .gitignore 対象を守りつつ未追跡ファイルを削除する', () => {
    let repo = createInitialRepo({
      repoName: 'clean-test',
      files: { '.gitignore': '*.log\n', 'index.ts': 'export const ok = true;\n' },
    });
    repo = writeWorkingFile(repo, 'junk1.tmp', 'tmp1');
    repo = writeWorkingFile(repo, 'junk2.bak', 'tmp2');
    repo = writeWorkingFile(repo, 'keep.log', 'ignored log');

    const dry = executeCommand(repo, 'git clean -n');
    expect(dry.exitCode).toBe(0);
    expect(dry.lines.some((l) => l.text.includes('junk1.tmp'))).toBe(true);
    expect(dry.state.workingDir['junk1.tmp']).toBe('tmp1');

    const force = executeCommand(dry.state, 'git clean -f');
    expect(force.exitCode).toBe(0);
    expect(force.state.workingDir['junk1.tmp']).toBeUndefined();
    expect(force.state.workingDir['junk2.bak']).toBeUndefined();
    // .gitignore 対象の keep.log は -x なしでは残る
    expect(force.state.workingDir['keep.log']).toBe('ignored log');
    expect(force.state.cleanedFiles.sort()).toEqual(['junk1.tmp', 'junk2.bak']);

    // -fx なら .gitignore 対象も削除する
    const forceX = executeCommand(force.state, 'git clean -fx');
    expect(forceX.exitCode).toBe(0);
    expect(forceX.state.workingDir['keep.log']).toBeUndefined();
  });

  it('git grep / git grep -i でリポジトリ全体を横断検索できる', () => {
    const repo = createInitialRepo({
      repoName: 'grep-test',
      files: {
        'src/a.ts': 'export const LEGACY_TOKEN = "old";\n',
        'src/b.ts': 'export const legacy_token = "old2";\n',
        'src/c.ts': 'export const MODERN = "new";\n',
      },
    });
    const exact = executeCommand(repo, 'git grep LEGACY_TOKEN');
    expect(exact.exitCode).toBe(0);
    expect(exact.lines.some((l) => l.text.includes('src/a.ts:1:'))).toBe(true);
    expect(exact.lines.some((l) => l.text.includes('src/b.ts'))).toBe(false);

    const ignoreCase = executeCommand(repo, 'git grep -i LEGACY_TOKEN');
    expect(ignoreCase.exitCode).toBe(0);
    expect(ignoreCase.lines.some((l) => l.text.includes('src/a.ts:1:'))).toBe(true);
    expect(ignoreCase.lines.some((l) => l.text.includes('src/b.ts:1:'))).toBe(true);
  });

  it('git branch -m 改名、未マージに対する -d 保護ブロック、-D 強制削除、および git switch - / --detach が動作する', () => {
    let repo = createInitialRepo({
      repoName: 'branch-v4-test',
      files: { 'a.ts': 'v1\n' },
    });
    const initialHash = getHeadCommitHash(repo);

    repo = executeCommand(repo, 'git switch -c typo-branch').state;
    repo = writeWorkingFile(repo, 'exp.ts', 'experiment\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "wip: exp"').state;

    // -m で現在ブランチを改名
    const rename = executeCommand(repo, 'git branch -m feature/clean');
    expect(rename.exitCode).toBe(0);
    repo = rename.state;
    expect(getCurrentBranch(repo)).toBe('feature/clean');
    expect(repo.branches['typo-branch']).toBeUndefined();
    expect(repo.renamedBranches).toContainEqual({ from: 'typo-branch', to: 'feature/clean' });

    // git switch - で直前の main へ戻る
    const swBack = executeCommand(repo, 'git switch -');
    expect(swBack.exitCode).toBe(0);
    repo = swBack.state;
    expect(getCurrentBranch(repo)).toBe('main');

    // 未マージの feature/clean に対する -d は保護エラー、-D なら削除成功
    const safeDel = executeCommand(repo, 'git branch -d feature/clean');
    expect(safeDel.exitCode).toBe(1);
    expect(safeDel.state.branches['feature/clean']).toBeDefined();

    const forceDel = executeCommand(repo, 'git branch -D feature/clean');
    expect(forceDel.exitCode).toBe(0);
    repo = forceDel.state;
    expect(repo.branches['feature/clean']).toBeUndefined();

    // --detach で detached HEAD へ移動できる
    const detach = executeCommand(repo, `git switch --detach ${initialHash.slice(0, 7)}`);
    expect(detach.exitCode).toBe(0);
    expect(getCurrentBranch(detach.state)).toBeNull();
    expect(getHeadCommitHash(detach.state)).toBe(initialHash);
  });

  it('git merge --squash と git merge --no-ff がそれぞれ期待通りのDAGを生成する', () => {
    let repo = createInitialRepo({
      repoName: 'merge-opts-test',
      files: { 'a.ts': 'base\n' },
    });
    repo = executeCommand(repo, 'git switch -c feat/multi').state;
    repo = writeWorkingFile(repo, 'f1.ts', '1\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "wip 1"').state;
    repo = writeWorkingFile(repo, 'f2.ts', '2\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "wip 2"').state;
    repo = executeCommand(repo, 'git switch main').state;

    // --squash: コミットせずステージングに束ねる
    const sq = executeCommand(repo, 'git merge --squash feat/multi');
    expect(sq.exitCode).toBe(0);
    expect(sq.meta?.squashMerged).toBe(true);
    const sqCommit = executeCommand(sq.state, 'git commit -m "feat: squash統合"');
    expect(sqCommit.exitCode).toBe(0);
    const sqHead = getHeadCommitHash(sqCommit.state);
    expect(sqCommit.state.commits[sqHead].parents).toHaveLength(1);
    expect(sqCommit.state.commits[sqHead].tree['f1.ts']).toBe('1\n');
    expect(sqCommit.state.commits[sqHead].tree['f2.ts']).toBe('2\n');

    // --no-ff: Fast-forward可能でも明示的に2親マージコミットを作る
    const noff = executeCommand(repo, 'git merge --no-ff feat/multi');
    expect(noff.exitCode).toBe(0);
    const noffHead = getHeadCommitHash(noff.state);
    expect(noff.state.commits[noffHead].parents).toHaveLength(2);
  });

  it('git pull --rebase、git push --force-with-lease（stale拒否含む）、git push origin --delete、diff --stat、log --grep/--author が動作する', () => {
    let repo = createInitialRepo({
      repoName: 'remote-v4-test',
      author: 'alice',
      files: { 'a.ts': 'base\n' },
    });
    repo = executeCommand(repo, 'git switch -c feat/api').state;
    repo = writeWorkingFile(repo, 'api.ts', 'export const v = 1;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: api実装"', 'bob').state;
    repo = executeCommand(repo, 'git push -u origin feat/api').state;

    // origin/main を先行更新
    repo = commitDirectlyToRemote(repo, {
      branch: 'main',
      author: 'carol',
      message: 'chore: main先行更新',
      patchFiles: { 'main.ts': 'export const m = 1;\n' },
    }).state;

    // pull --rebase origin main で一直線リベース
    const pullRb = executeCommand(repo, 'git pull --rebase origin main');
    expect(pullRb.exitCode).toBe(0);
    repo = pullRb.state;
    expect(repo.commits[getHeadCommitHash(repo)].parents).toEqual([repo.remote.branches['main']]);

    // 通常の push は non-fast-forward で拒否
    expect(executeCommand(repo, 'git push').exitCode).toBe(1);

    // もし他人が origin/feat/api を裏で更新していたら --force-with-lease は stale info で安全に拒否する！
    const staleRepo = commitDirectlyToRemote(repo, {
      branch: 'feat/api',
      author: 'carol',
      message: 'fix: 同僚が先にpushした変更',
      patchFiles: { 'other.ts': '1\n' },
    }).state;
    const stalePush = executeCommand(staleRepo, 'git push --force-with-lease');
    expect(stalePush.exitCode).toBe(1);
    expect(stalePush.lines.some((l) => l.text.includes('stale info'))).toBe(true);

    // リース一致していれば --force-with-lease が成功する
    const leasePush = executeCommand(repo, 'git push --force-with-lease');
    expect(leasePush.exitCode).toBe(0);
    expect(leasePush.meta?.forcePush).toBe(true);
    repo = leasePush.state;
    expect(repo.forcePushedBranches).toContain('feat/api');

    // リモート main の削除は拒否され、feat/api は削除できる
    expect(executeCommand(repo, 'git push origin --delete main').exitCode).toBe(1);
    const delRemote = executeCommand(repo, 'git push origin --delete feat/api');
    expect(delRemote.exitCode).toBe(0);
    expect(delRemote.state.remote.branches['feat/api']).toBeUndefined();
    expect(delRemote.state.deletedRemoteBranches).toContain('feat/api');

    // git diff --stat & git log --grep / --author
    repo = writeWorkingFile(repo, 'api.ts', 'export const v = 2;\nexport const w = 3;\n');
    const diffStat = executeCommand(repo, 'git diff --stat');
    expect(diffStat.exitCode).toBe(0);
    expect(diffStat.lines.some((l) => l.text.includes('api.ts'))).toBe(true);

    const logGrep = executeCommand(repo, 'git log --oneline --grep="api" --author="bob"');
    expect(logGrep.exitCode).toBe(0);
    expect(logGrep.lines.some((l) => l.text.includes('api実装'))).toBe(true);
  });

  it('git restore --source=HEAD~1 および git checkout HEAD~1 -- <file> で過去コミットから誤削除ファイルを復元できる', () => {
    let repo = createInitialRepo({
      repoName: 'restore-src-test',
      files: {
        'config/prod.json': '{"env":"production"}\n',
        'src/billing.ts': 'export const FEE = 0.03;\n',
      },
    });
    repo = executeCommand(repo, 'git rm config/prod.json src/billing.ts').state;
    repo = executeCommand(repo, 'git commit -m "chore: 誤削除"').state;
    expect(repo.workingDir['config/prod.json']).toBeUndefined();
    expect(repo.workingDir['src/billing.ts']).toBeUndefined();

    const r1 = executeCommand(repo, 'git restore --source=HEAD~1 src/billing.ts');
    expect(r1.exitCode).toBe(0);
    expect(r1.meta?.restoredFromRef).toBe('HEAD~1');
    expect(r1.state.workingDir['src/billing.ts']).toContain('FEE = 0.03');

    const r2 = executeCommand(r1.state, 'git checkout HEAD~1 -- config/prod.json');
    expect(r2.exitCode).toBe(0);
    expect(r2.state.workingDir['config/prod.json']).toContain('"production"');

    const committed = executeCommand(
      executeCommand(r2.state, 'git add .').state,
      'git commit -m "fix: 復元"',
    );
    expect(committed.exitCode).toBe(0);
    const headTree = committed.state.commits[getHeadCommitHash(committed.state)].tree;
    expect(headTree['src/billing.ts']).toContain('FEE = 0.03');
    expect(headTree['config/prod.json']).toContain('"production"');
  });

  it('git switch -c <branch> <SHA> で誤削除したブランチを reflog のコミット SHA から復活できる', () => {
    let repo = createInitialRepo({
      repoName: 'rescue-branch-test',
      files: { 'index.ts': 'export const v = 1;\n' },
    });
    repo = executeCommand(repo, 'git switch -c feature/lost').state;
    repo = writeWorkingFile(repo, 'src/lost.ts', 'export const SAVED = true;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: lost work"').state;
    const lostHash = getHeadCommitHash(repo);

    repo = executeCommand(repo, 'git switch main').state;
    const del = executeCommand(repo, 'git branch -D feature/lost');
    expect(del.exitCode).toBe(0);
    repo = del.state;
    expect(repo.branches['feature/lost']).toBeUndefined();

    // reflog には SHA が残っている
    const reflog = executeCommand(repo, 'git reflog');
    expect(reflog.lines.some((l) => l.text.includes(shortHash(lostHash)))).toBe(true);

    const rescue = executeCommand(repo, `git switch -c rescue/lost ${shortHash(lostHash)}`);
    expect(rescue.exitCode).toBe(0);
    expect(getCurrentBranch(rescue.state)).toBe('rescue/lost');
    expect(getHeadCommitHash(rescue.state)).toBe(lostHash);
    expect(rescue.state.workingDir['src/lost.ts']).toContain('SAVED = true');
  });

  it('Issues の作成・コメント・ラベル切替・担当アサイン・クローズ・再オープンが正しく動作する', () => {
    const init = createInitialRepo({
      repoName: 'issue-crud-test',
      files: { 'README.md': '# Issue CRUD\n' },
    });

    const created = createIssue(init, {
      title: '検索バーのバグ',
      body: '0件のときクラッシュする',
      author: 'qa-bot',
      labels: ['bug'],
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;
    expect(created.issue.number).toBe(1);
    let repo = created.state;

    const labeled = toggleIssueLabel(repo, 1, 'incident', 'you');
    expect(labeled.ok).toBe(true);
    if (!labeled.ok) return;
    expect(labeled.issue.labels).toContain('incident');
    repo = labeled.state;

    const assigned = toggleIssueAssignee(repo, 1, 'you', 'you');
    expect(assigned.ok).toBe(true);
    if (!assigned.ok) return;
    expect(assigned.issue.assignees).toEqual(['you']);
    repo = assigned.state;

    const commented = commentOnIssue(repo, 1, {
      author: 'you',
      authorRole: '管理者',
      body: '調査開始します',
    });
    expect(commented.ok).toBe(true);
    if (!commented.ok) return;
    expect(commented.issue.events.some((e) => e.type === 'comment' && e.body === '調査開始します')).toBe(
      true,
    );
    repo = commented.state;

    const closed = closeIssue(repo, 1, 'you', '管理者', '対応完了');
    expect(closed.ok).toBe(true);
    if (!closed.ok) return;
    expect(closed.issue.status).toBe('closed');
    repo = closed.state;

    const reopened = reopenIssue(repo, 1, 'you', '管理者');
    expect(reopened.ok).toBe(true);
    if (!reopened.ok) return;
    expect(reopened.issue.status).toBe('open');
  });

  it('mergePullRequest は PR 本文の Closes #1 / Fixes #2 を検出して該当 Open Issue を自動クローズする', () => {
    expect(extractClosingIssueNumbers('Closes #1, fixes #2 and resolves #10')).toEqual([1, 2, 10]);

    let repo = createInitialRepo({
      repoName: 'auto-close-test',
      files: { 'src/app.ts': 'export const ok = false;\n' },
    });
    const i1 = createIssue(repo, { title: 'Bug 1', body: 'd1', author: 'qa', labels: ['bug'] });
    if (!i1.ok) throw new Error(i1.error);
    const i2 = createIssue(i1.state, { title: 'Bug 2', body: 'd2', author: 'qa', labels: ['bug'] });
    if (!i2.ok) throw new Error(i2.error);
    const i3 = createIssue(i2.state, { title: 'Other', body: 'd3', author: 'qa', labels: ['enhancement'] });
    if (!i3.ok) throw new Error(i3.error);
    repo = i3.state;

    repo = executeCommand(repo, 'git switch -c fix/bugs').state;
    repo = writeWorkingFile(repo, 'src/app.ts', 'export const ok = true;\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "fix: bugs"').state;
    repo = executeCommand(repo, 'git push -u origin fix/bugs').state;

    const pr = createPullRequest(repo, {
      title: 'fix: 2件のバグ修正',
      description: 'Closes #1\nFixes #2',
      baseBranch: 'main',
      headBranch: 'fix/bugs',
      author: 'you',
    });
    if (!pr.ok) throw new Error(pr.error);

    const merged = mergePullRequest(pr.state, pr.pr.number, 'reviewer', '管理者');
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;

    const after1 = merged.state.remote.issues.find((i) => i.number === 1);
    const after2 = merged.state.remote.issues.find((i) => i.number === 2);
    const after3 = merged.state.remote.issues.find((i) => i.number === 3);
    expect(after1?.status).toBe('closed');
    expect(after1?.closedByPrNumber).toBe(pr.pr.number);
    expect(after2?.status).toBe('closed');
    expect(after2?.closedByPrNumber).toBe(pr.pr.number);
    expect(after3?.status).toBe('open');
  });
});

