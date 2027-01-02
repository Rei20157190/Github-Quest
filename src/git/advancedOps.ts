import {
  findMergeBase,
  generateCommitHash,
  getCurrentBranch,
  getHeadCommitHash,
  isAncestor,
  shortHash,
} from './dag.ts';
import { diffTrees, splitLines, threeWayMergeText } from './diff.ts';
import {
  cloneRepoState,
  getWorkingTreeStatus,
  gitFetch,
  nextTimestamp,
  recordReflog,
  resolveRef,
} from './engine.ts';
import type {
  CommandExecutionResult,
  GitCommit,
  GitRepoState,
  TerminalLine,
} from './types.ts';

/**
 * git reset [--soft | --mixed | --hard] <ref> 実装。
 * - --soft: HEAD（ブランチポインタ）のみ移動、index と workingDir は保持
 * - --mixed（既定）: HEAD と index を移動、workingDir は保持
 * - --hard: HEAD・index・workingDir すべてをターゲットコミットへ戻す
 */
export function gitReset(
  state: GitRepoState,
  mode: 'soft' | 'mixed' | 'hard',
  targetRef: string,
): CommandExecutionResult {
  const targetHash = resolveRef(state, targetRef);
  const targetCommit = targetHash ? state.commits[targetHash] : undefined;
  if (!targetHash || !targetCommit) {
    return {
      state,
      lines: [{ text: `fatal: ambiguous argument '${targetRef}': unknown revision`, tone: 'error' }],
      exitCode: 128,
      action: 'reset',
    };
  }

  const next = cloneRepoState(state);
  if (next.head.type === 'branch') {
    next.branches[next.head.branch] = targetHash;
  } else {
    next.head = { type: 'detached', hash: targetHash };
  }

  if (mode === 'mixed' || mode === 'hard') {
    next.index = { ...targetCommit.tree };
  }
  if (mode === 'hard') {
    next.workingDir = { ...targetCommit.tree };
    next.mergeState = null;
  }

  const ts = nextTimestamp(next);
  recordReflog(next, targetHash, 'reset', `moving to ${targetRef}`, ts);

  const modeNote =
    mode === 'soft'
      ? '（ステージ済み変更はそのまま保持されました）'
      : mode === 'mixed'
        ? '（ステージを解除し、ファイル編集内容は保持されました）'
        : '（ワーキングツリーまで完全に巻き戻されました）';

  return {
    state: next,
    lines: [
      {
        text: `HEAD is now at ${shortHash(targetHash)} ${targetCommit.message}`,
        tone: mode === 'hard' ? 'warning' : 'success',
      },
      { text: modeNote, tone: 'muted' },
    ],
    exitCode: 0,
    action: 'reset',
    meta: { commitHash: targetHash },
  };
}

/**
 * git revert <commit> 実装。
 * 履歴を書き換えずに、指定コミットの変更を打ち消す新しいコミットを安全に追加する。
 */
export function gitRevert(
  state: GitRepoState,
  targetRef: string,
  author = 'you',
): CommandExecutionResult {
  if (!targetRef) {
    return {
      state,
      lines: [{ text: 'fatal: revert 対象のコミットを指定してください（例: git revert HEAD）', tone: 'error' }],
      exitCode: 128,
      action: 'revert',
    };
  }
  const st = getWorkingTreeStatus(state);
  if (!st.isClean) {
    return {
      state,
      lines: [{ text: 'error: 未コミットの変更があるため revert できません。先に commit または restore してください。', tone: 'error' }],
      exitCode: 1,
      action: 'revert',
    };
  }

  const targetHash = resolveRef(state, targetRef);
  const targetCommit = targetHash ? state.commits[targetHash] : undefined;
  if (!targetHash || !targetCommit) {
    return {
      state,
      lines: [{ text: `fatal: bad revision '${targetRef}'`, tone: 'error' }],
      exitCode: 128,
      action: 'revert',
    };
  }

  const next = cloneRepoState(state);
  const headHash = getHeadCommitHash(next);
  const parentHash = targetCommit.parents[0];
  const parentTree = parentHash ? next.commits[parentHash]?.tree ?? {} : {};
  const targetTree = targetCommit.tree;
  const oursTree = next.commits[headHash].tree;

  // 逆パッチ3-wayマージ: base = targetTree, ours = oursTree, theirs = parentTree
  const allPaths = Array.from(
    new Set([...Object.keys(targetTree), ...Object.keys(oursTree), ...Object.keys(parentTree)]),
  ).sort();
  const revertedTree: Record<string, string> = {};
  const conflictedFiles: string[] = [];

  for (const p of allPaths) {
    const baseVal = targetTree[p];
    const oursVal = oursTree[p];
    const theirsVal = parentTree[p];

    if (oursVal === theirsVal || theirsVal === baseVal) {
      if (oursVal !== undefined) revertedTree[p] = oursVal;
    } else if (oursVal === baseVal) {
      if (theirsVal !== undefined) revertedTree[p] = theirsVal;
    } else {
      const m = threeWayMergeText(
        baseVal ?? '',
        oursVal ?? '',
        theirsVal ?? '',
        'HEAD',
        `parent of ${shortHash(targetHash)}`,
      );
      revertedTree[p] = m.merged;
      if (m.hasConflict) conflictedFiles.push(p);
    }
  }

  if (conflictedFiles.length > 0) {
    next.workingDir = revertedTree;
    next.mergeState = {
      targetRef: `revert ${shortHash(targetHash)}`,
      targetCommitHash: targetHash,
      conflictedFiles,
    };
    next.conflictsEncountered += 1;
    return {
      state: next,
      lines: [
        ...conflictedFiles.map((f) => ({
          text: `CONFLICT (content): Merge conflict in ${f}`,
          tone: 'error' as const,
        })),
        { text: 'revert 中にコンフリクトが発生しました。エディタで解消してコミットしてください。', tone: 'warning' },
      ],
      exitCode: 1,
      action: 'revert',
      meta: { hadConflict: true },
    };
  }

  const revertMsg = `Revert "${targetCommit.message}"`;
  const ts = nextTimestamp(next);
  const newHash = generateCommitHash([headHash], revertMsg, revertedTree, next.historyCounter);
  next.commits[newHash] = {
    hash: newHash,
    parents: [headHash],
    message: revertMsg,
    author,
    timestamp: ts,
    tree: { ...revertedTree },
  };
  if (next.head.type === 'branch') {
    next.branches[next.head.branch] = newHash;
  } else {
    next.head = { type: 'detached', hash: newHash };
  }
  next.index = { ...revertedTree };
  next.workingDir = { ...revertedTree };
  recordReflog(next, newHash, 'revert', revertMsg, ts);

  const branchLabel = getCurrentBranch(next) ?? 'HEAD';
  return {
    state: next,
    lines: [
      { text: `[${branchLabel} ${shortHash(newHash)}] ${revertMsg}`, tone: 'success' },
      { text: `コミット ${shortHash(targetHash)} の変更を安全に打ち消しました。`, tone: 'info' },
    ],
    exitCode: 0,
    action: 'revert',
    meta: { branch: branchLabel, commitHash: newHash },
  };
}

/**
 * git rebase <upstream> 実装。
 * 現在ブランチの独自コミット列を upstream ブランチの先端へ一直線に付け替える。
 */
export function gitRebase(
  state: GitRepoState,
  upstreamRef: string,
  author = 'you',
): CommandExecutionResult {
  if (!upstreamRef) {
    return {
      state,
      lines: [{ text: 'fatal: rebase 先のブランチを指定してください（例: git rebase main）', tone: 'error' }],
      exitCode: 128,
      action: 'rebase',
    };
  }
  const st = getWorkingTreeStatus(state);
  if (!st.isClean) {
    return {
      state,
      lines: [{ text: 'error: 未コミットの変更があるため rebase できません。先に commit または stash してください。', tone: 'error' }],
      exitCode: 1,
      action: 'rebase',
    };
  }

  const upstreamHash = resolveRef(state, upstreamRef);
  if (!upstreamHash || !state.commits[upstreamHash]) {
    return {
      state,
      lines: [{ text: `fatal: invalid upstream '${upstreamRef}'`, tone: 'error' }],
      exitCode: 128,
      action: 'rebase',
    };
  }

  const headHash = getHeadCommitHash(state);
  const currentBranch = getCurrentBranch(state) ?? 'HEAD';

  if (headHash === upstreamHash || isAncestor(state.commits, upstreamHash, headHash)) {
    return {
      state,
      lines: [{ text: `Current branch ${currentBranch} is up to date.`, tone: 'muted' }],
      exitCode: 0,
      action: 'rebase',
    };
  }

  const next = cloneRepoState(state);

  // Fast-Forward できる場合（現在HEADがupstreamの祖先）
  if (isAncestor(next.commits, headHash, upstreamHash)) {
    const upTree = { ...next.commits[upstreamHash].tree };
    if (next.head.type === 'branch') {
      next.branches[next.head.branch] = upstreamHash;
    } else {
      next.head = { type: 'detached', hash: upstreamHash };
    }
    next.index = { ...upTree };
    next.workingDir = { ...upTree };
    recordReflog(next, upstreamHash, 'rebase', `fast-forward to ${upstreamRef}`, nextTimestamp(next));
    return {
      state: next,
      lines: [{ text: `Fast-forwarded ${currentBranch} to ${upstreamRef}.`, tone: 'success' }],
      exitCode: 0,
      action: 'rebase',
      meta: { branch: currentBranch, commitHash: upstreamHash },
    };
  }

  // mergeBase から headHash までの第1親チェーン（再生対象コミット列）を古い順に収集
  const mergeBaseHash = findMergeBase(next.commits, headHash, upstreamHash);
  const toReplay: GitCommit[] = [];
  let cursor: string | undefined = headHash;
  const guard = new Set<string>();
  while (cursor && cursor !== mergeBaseHash && !guard.has(cursor)) {
    guard.add(cursor);
    const c: GitCommit | undefined = next.commits[cursor];
    if (!c) break;
    if (c.parents.length <= 1) {
      toReplay.unshift(c);
    }
    cursor = c.parents[0];
  }

  let newTipHash = upstreamHash;
  const lines: TerminalLine[] = [];

  for (const commit of toReplay) {
    const commitParentHash = commit.parents[0];
    const baseTree = commitParentHash ? next.commits[commitParentHash]?.tree ?? {} : {};
    const oursTree = next.commits[newTipHash].tree;
    const theirsTree = commit.tree;

    const allPaths = Array.from(
      new Set([...Object.keys(baseTree), ...Object.keys(oursTree), ...Object.keys(theirsTree)]),
    ).sort();
    const replayedTree: Record<string, string> = {};
    const conflictedFiles: string[] = [];

    for (const p of allPaths) {
      const b = baseTree[p];
      const o = oursTree[p];
      const t = theirsTree[p];
      if (o === t || t === b) {
        if (o !== undefined) replayedTree[p] = o;
      } else if (o === b) {
        if (t !== undefined) replayedTree[p] = t;
      } else {
        const m = threeWayMergeText(b ?? '', o ?? '', t ?? '', upstreamRef, commit.message);
        replayedTree[p] = m.merged;
        if (m.hasConflict) conflictedFiles.push(p);
      }
    }

    if (conflictedFiles.length > 0) {
      return {
        state,
        lines: [
          ...conflictedFiles.map((f) => ({
            text: `CONFLICT (content): Merge conflict in ${f} while rebasing "${commit.message}"`,
            tone: 'error' as const,
          })),
          {
            text: 'ヒント: コンフリクトが発生しました。競合する変更を整理するか、`git merge` で統合してください。',
            tone: 'warning',
          },
        ],
        exitCode: 1,
        action: 'rebase',
        meta: { hadConflict: true },
      };
    }

    const ts = nextTimestamp(next);
    const replayedHash = generateCommitHash(
      [newTipHash],
      commit.message,
      replayedTree,
      next.historyCounter,
    );
    next.commits[replayedHash] = {
      hash: replayedHash,
      parents: [newTipHash],
      message: commit.message,
      author: commit.author || author,
      timestamp: ts,
      tree: { ...replayedTree },
    };
    newTipHash = replayedHash;
    lines.push({
      text: `Replaying: ${shortHash(replayedHash)} ${commit.message}`,
      tone: 'muted',
    });
  }

  const finalTree = { ...next.commits[newTipHash].tree };
  if (next.head.type === 'branch') {
    next.branches[next.head.branch] = newTipHash;
  } else {
    next.head = { type: 'detached', hash: newTipHash };
  }
  next.index = { ...finalTree };
  next.workingDir = { ...finalTree };
  recordReflog(
    next,
    newTipHash,
    'rebase (finish)',
    `returning to refs/heads/${currentBranch}`,
    nextTimestamp(next),
  );

  lines.push({
    text: `Successfully rebased and updated refs/heads/${currentBranch}.`,
    tone: 'success',
  });

  return {
    state: next,
    lines,
    exitCode: 0,
    action: 'rebase',
    meta: { branch: currentBranch, commitHash: newTipHash },
  };
}

/** git reflog 実装（HEAD移動履歴の一覧表示） */
export function gitReflog(state: GitRepoState, limit = 20): CommandExecutionResult {
  if (state.reflog.length === 0) {
    return {
      state,
      lines: [{ text: '(reflog 履歴はありません)', tone: 'muted' }],
      exitCode: 0,
      action: 'reflog',
    };
  }
  const entries = state.reflog.slice(0, limit);
  const lines: TerminalLine[] = entries.map((e, idx) => ({
    text: `${shortHash(e.hash)} HEAD@{${idx}}: ${e.action}: ${e.message}`,
    tone: idx === 0 ? 'info' : 'default',
  }));
  return { state, lines, exitCode: 0, action: 'reflog' };
}

/** git show <ref> 実装（コミット詳細とUnified Diff表示） */
export function gitShow(state: GitRepoState, targetRef = 'HEAD'): CommandExecutionResult {
  const hash = resolveRef(state, targetRef);
  const commit = hash ? state.commits[hash] : undefined;
  if (!hash || !commit) {
    return {
      state,
      lines: [{ text: `fatal: bad object ${targetRef}`, tone: 'error' }],
      exitCode: 128,
      action: 'show',
    };
  }

  const parentHash = commit.parents[0];
  const parentTree = parentHash ? state.commits[parentHash]?.tree ?? {} : {};
  const diffs = diffTrees(parentTree, commit.tree);

  const lines: TerminalLine[] = [
    { text: `commit ${commit.hash}`, tone: 'warning' },
    { text: `Author: ${commit.author}`, tone: 'muted' },
    { text: '' },
    { text: `    ${commit.message}`, tone: 'default' },
    { text: '' },
  ];

  for (const d of diffs) {
    lines.push({ text: `diff --git a/${d.filePath} b/${d.filePath}`, tone: 'info' });
    for (const h of d.hunks) {
      lines.push({ text: h.header, tone: 'diff-hunk' });
      for (const l of h.lines) {
        if (l.type === 'add') lines.push({ text: `+${l.content}`, tone: 'diff-add' });
        else if (l.type === 'del') lines.push({ text: `-${l.content}`, tone: 'diff-del' });
        else lines.push({ text: ` ${l.content}`, tone: 'default' });
      }
    }
  }

  return { state, lines, exitCode: 0, action: 'show', meta: { commitHash: hash } };
}

/** git blame <file> 実装（各行を最後に変更したコミットSHAと作成者を追跡表示） */
export function gitBlame(state: GitRepoState, filePath: string): CommandExecutionResult {
  if (!filePath) {
    return {
      state,
      lines: [{ text: 'usage: git blame <ファイル名>', tone: 'warning' }],
      exitCode: 1,
      action: 'blame',
    };
  }
  const headHash = getHeadCommitHash(state);
  const headCommit = state.commits[headHash];
  const content = headCommit?.tree[filePath];
  if (content === undefined) {
    return {
      state,
      lines: [{ text: `fatal: no such path '${filePath}' in HEAD`, tone: 'error' }],
      exitCode: 128,
      action: 'blame',
    };
  }

  // HEADから第1親を辿って履歴チェーンを作成
  const chain: GitCommit[] = [];
  let cursor: string | undefined = headHash;
  const seen = new Set<string>();
  while (cursor && !seen.has(cursor)) {
    seen.add(cursor);
    const c: GitCommit | undefined = state.commits[cursor];
    if (!c) break;
    chain.push(c);
    cursor = c.parents[0];
  }

  const currentLines = splitLines(content);
  const output: TerminalLine[] = currentLines.map((lineText, idx) => {
    // この行を初めて（最新の変更として）導入したコミットを特定
    let blamed = chain[chain.length - 1];
    for (let ci = 0; ci < chain.length; ci++) {
      const c = chain[ci];
      const p = chain[ci + 1];
      const cLines = splitLines(c.tree[filePath] ?? '');
      const pLines = p ? splitLines(p.tree[filePath] ?? '') : [];
      if (cLines.includes(lineText) && !pLines.includes(lineText)) {
        blamed = c;
        break;
      }
    }
    const lineNo = String(idx + 1).padStart(2, ' ');
    const authorPad = blamed.author.padEnd(13, ' ');
    return {
      text: `${shortHash(blamed.hash)} (${authorPad} ${lineNo}) ${lineText}`,
      tone: 'default',
    };
  });

  return { state, lines: output, exitCode: 0, action: 'blame' };
}

/** git mv <src> <dest> 実装（ファイル名変更・移動をステージング込みで実行） */
export function gitMv(
  state: GitRepoState,
  src: string,
  dest: string,
): CommandExecutionResult {
  if (!src || !dest) {
    return {
      state,
      lines: [{ text: 'usage: git mv <元のファイル名> <新しいファイル名>', tone: 'warning' }],
      exitCode: 1,
      action: 'mv',
    };
  }
  if (state.workingDir[src] === undefined) {
    return {
      state,
      lines: [{ text: `fatal: bad source, source=${src}, destination=${dest}`, tone: 'error' }],
      exitCode: 128,
      action: 'mv',
    };
  }
  if (state.workingDir[dest] !== undefined) {
    return {
      state,
      lines: [{ text: `fatal: destination exists, source=${src}, destination=${dest}`, tone: 'error' }],
      exitCode: 128,
      action: 'mv',
    };
  }

  const next = cloneRepoState(state);
  const content = next.workingDir[src];
  delete next.workingDir[src];
  delete next.index[src];
  next.workingDir[dest] = content;
  next.index[dest] = content;

  return {
    state: next,
    lines: [{ text: `ファイル名を変更しステージしました: ${src} -> ${dest}`, tone: 'success' }],
    exitCode: 0,
    action: 'mv',
  };
}

/** git rm [--cached] <file...> 実装 */
export function gitRm(
  state: GitRepoState,
  targets: string[],
  cached: boolean,
): CommandExecutionResult {
  if (targets.length === 0) {
    return {
      state,
      lines: [{ text: 'usage: git rm [--cached] <ファイル名>', tone: 'warning' }],
      exitCode: 1,
      action: 'rm',
    };
  }
  const next = cloneRepoState(state);
  const lines: TerminalLine[] = [];

  for (const file of targets) {
    if (next.index[file] === undefined && next.workingDir[file] === undefined) {
      return {
        state,
        lines: [{ text: `fatal: pathspec '${file}' did not match any files`, tone: 'error' }],
        exitCode: 128,
        action: 'rm',
      };
    }
    delete next.index[file];
    if (!cached) {
      delete next.workingDir[file];
    }
    lines.push({
      text: cached ? `rm '${file}' (追跡解除・手元ファイルは保持)` : `rm '${file}'`,
      tone: 'warning',
    });
  }

  return { state: next, lines, exitCode: 0, action: 'rm' };
}

/** git merge --abort 実装（コンフリクト発生中のマージを安全に中止しHEADへ戻す） */
export function gitMergeAbort(state: GitRepoState): CommandExecutionResult {
  if (!state.mergeState) {
    return {
      state,
      lines: [{ text: 'fatal: There is no merge to abort (MERGE_HEAD missing).', tone: 'error' }],
      exitCode: 128,
      action: 'merge',
    };
  }
  const next = cloneRepoState(state);
  const headHash = getHeadCommitHash(next);
  const headTree = { ...next.commits[headHash].tree };
  next.mergeState = null;
  next.index = { ...headTree };
  next.workingDir = { ...headTree };

  return {
    state: next,
    lines: [{ text: '進行中のマージを中止し、HEAD の状態へ戻しました。', tone: 'info' }],
    exitCode: 0,
    action: 'merge',
  };
}

/** git pull --rebase [origin] [branch] 実装 */
export function gitPullRebase(
  state: GitRepoState,
  remoteName = 'origin',
  branchArg?: string,
  author = 'you',
): CommandExecutionResult {
  const fetchRes = gitFetch(state, remoteName);
  if (fetchRes.exitCode !== 0) {
    return { ...fetchRes, action: 'pull' };
  }

  const currentBranch = getCurrentBranch(fetchRes.state);
  const targetBranch = branchArg ?? currentBranch ?? fetchRes.state.defaultBranch;

  if (!fetchRes.state.remoteTracking[targetBranch]) {
    return {
      state: fetchRes.state,
      lines: [
        ...fetchRes.lines,
        { text: `fatal: couldn't find remote ref ${targetBranch}`, tone: 'error' },
      ],
      exitCode: 128,
      action: 'pull',
    };
  }

  const rebaseRes = gitRebase(fetchRes.state, `origin/${targetBranch}`, author);
  return {
    state: rebaseRes.state,
    lines: [...fetchRes.lines, ...rebaseRes.lines],
    exitCode: rebaseRes.exitCode,
    action: 'pull',
    meta: rebaseRes.meta,
  };
}
