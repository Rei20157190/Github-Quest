import {
  collectCommitsSorted,
  findMergeBase,
  generateCommitHash,
  getAheadBehind,
  getCurrentBranch,
  getHeadCommitHash,
  getHeadTree,
  isAncestor,
  shortHash,
} from './dag.ts';
import {
  computeFileDiff,
  diffTrees,
  hasConflictMarkers,
  threeWayMergeText,
} from './diff.ts';
import { isPathIgnored } from './ignore.ts';
import { extractClosingIssueNumbers } from './issueOps.ts';
import type {
  CommandExecutionResult,
  FileDiff,
  FileStatusItem,
  GitCommit,
  GitRepoState,
  PullRequest,
  PullRequestReviewState,
  TerminalLine,
  WorkingTreeStatus,
} from './types.ts';

/** 状態オブジェクトを安全にディープコピーする */
export function cloneRepoState(state: GitRepoState): GitRepoState {
  return structuredClone(state);
}

/** コミット時刻を再現性のある単調増加タイムスタンプで採番する */
export function nextTimestamp(state: GitRepoState): number {
  state.historyCounter += 1;
  // 2026年1月1日を基準に1分刻みで進めることで履歴順序と表示を安定させる
  return 1767225600000 + state.historyCounter * 60_000;
}

/** git reflog へHEAD移動履歴を先頭追加する */
export function recordReflog(
  state: GitRepoState,
  hash: string,
  action: string,
  message: string,
  timestamp: number,
): void {
  state.reflog.unshift({ hash, action, message, timestamp });
  if (state.reflog.length > 80) {
    state.reflog.length = 80;
  }
}

/** 初期リポジトリ状態を作成する */
export function createInitialRepo(options: {
  owner?: string;
  repoName: string;
  files: Record<string, string>;
  initialMessage?: string;
  author?: string;
  withRemote?: boolean;
}): GitRepoState {
  const owner = options.owner ?? 'gitrole-quest';
  const defaultBranch = 'main';
  const initialTree = { ...options.files };
  const message = options.initialMessage ?? 'chore: 初期リポジトリを作成';
  const author = options.author ?? 'gitrole-bot';
  const initialHash = generateCommitHash([], message, initialTree, 1);

  const initialCommit: GitCommit = {
    hash: initialHash,
    parents: [],
    message,
    author,
    timestamp: 1767225600000,
    tree: { ...initialTree },
  };

  const withRemote = options.withRemote ?? true;

  return {
    owner,
    repoName: options.repoName,
    defaultBranch,
    head: { type: 'branch', branch: defaultBranch },
    previousBranch: null,
    branches: { [defaultBranch]: initialHash },
    remoteTracking: withRemote ? { [defaultBranch]: initialHash } : {},
    tags: {},
    commits: { [initialHash]: initialCommit },
    index: { ...initialTree },
    workingDir: { ...initialTree },
    mergeState: null,
    bisectState: null,
    stashes: [],
    reflog: [
      {
        hash: initialHash,
        action: 'commit (initial)',
        message,
        timestamp: 1767225600000,
      },
    ],
    remote: {
      branches: withRemote ? { [defaultBranch]: initialHash } : {},
      tags: {},
      commits: withRemote ? { [initialHash]: structuredClone(initialCommit) } : {},
      pullRequests: [],
      nextPrNumber: 1,
      issues: [],
      nextIssueNumber: 1,
    },
    historyCounter: 1,
    conflictsEncountered: 0,
    deletedBranches: [],
    renamedBranches: [],
    deletedRemoteBranches: [],
    forcePushedBranches: [],
    bisectFoundHashes: [],
    cleanedFiles: [],
    stashUsedCount: 0,
  };
}

/** ワーキングツリーのファイルを編集・作成して新しい状態を返す */
export function writeWorkingFile(
  state: GitRepoState,
  filePath: string,
  content: string,
): GitRepoState {
  const next = cloneRepoState(state);
  const cleaned = filePath.trim().replace(/^\/+/, '');
  if (!cleaned) {
    return next;
  }
  next.workingDir[cleaned] = content;
  return next;
}

/** ワーキングツリーからファイルを削除して新しい状態を返す */
export function deleteWorkingFile(state: GitRepoState, filePath: string): GitRepoState {
  const next = cloneRepoState(state);
  delete next.workingDir[filePath];
  return next;
}

/** 現在のワーキングツリー・ステージング・ブランチ差分状態を構造化して返す */
export function getWorkingTreeStatus(state: GitRepoState): WorkingTreeStatus {
  const branch = getCurrentBranch(state);
  const headHash = getHeadCommitHash(state);
  const headTree = getHeadTree(state);

  let ahead = 0;
  let behind = 0;
  let hasUpstream = false;
  if (branch && state.remoteTracking[branch]) {
    hasUpstream = true;
    const ab = getAheadBehind(state.commits, headHash, state.remoteTracking[branch]);
    ahead = ab.ahead;
    behind = ab.behind;
  }

  const conflictedSet = new Set(state.mergeState?.conflictedFiles ?? []);
  const gitignoreContent = state.workingDir['.gitignore'];
  const staged: FileStatusItem[] = [];
  const unstaged: FileStatusItem[] = [];
  const untracked: string[] = [];
  const ignored: string[] = [];

  // HEAD vs Index -> Staged
  const headIndexPaths = Array.from(
    new Set([...Object.keys(headTree), ...Object.keys(state.index)]),
  ).sort();
  for (const path of headIndexPaths) {
    if (conflictedSet.has(path)) continue;
    const inHead = headTree[path];
    const inIndex = state.index[path];
    if (inHead === undefined && inIndex !== undefined) {
      staged.push({ path, kind: 'added' });
    } else if (inHead !== undefined && inIndex === undefined) {
      staged.push({ path, kind: 'deleted' });
    } else if (inHead !== inIndex) {
      staged.push({ path, kind: 'modified' });
    }
  }

  // Index vs WorkingDir -> Unstaged / Untracked / Ignored
  const indexWorkPaths = Array.from(
    new Set([...Object.keys(state.index), ...Object.keys(state.workingDir)]),
  ).sort();
  for (const path of indexWorkPaths) {
    if (conflictedSet.has(path)) continue;
    const inIndex = state.index[path];
    const inWork = state.workingDir[path];
    if (inIndex === undefined && inWork !== undefined) {
      if (isPathIgnored(path, gitignoreContent)) {
        ignored.push(path);
      } else {
        untracked.push(path);
      }
    } else if (inIndex !== undefined && inWork === undefined) {
      unstaged.push({ path, kind: 'deleted' });
    } else if (inIndex !== inWork) {
      unstaged.push({ path, kind: 'modified' });
    }
  }

  const conflicted = [...conflictedSet].sort();
  const isClean =
    staged.length === 0 &&
    unstaged.length === 0 &&
    untracked.length === 0 &&
    conflicted.length === 0 &&
    state.mergeState === null;

  return {
    branch,
    headHash,
    ahead,
    behind,
    hasUpstream,
    staged,
    unstaged,
    untracked,
    ignored,
    conflicted,
    isClean,
  };
}

/** 特定コミットの祖先グラフから不足しているコミットをコピーする */
export function copyReachableCommits(
  source: Record<string, GitCommit>,
  target: Record<string, GitCommit>,
  tipHash: string,
): void {
  const stack = [tipHash];
  while (stack.length > 0) {
    const hash = stack.pop()!;
    if (target[hash] || !source[hash]) continue;
    target[hash] = structuredClone(source[hash]);
    for (const parent of source[hash].parents) {
      stack.push(parent);
    }
  }
}

/** ベースref文字列（サフィックスなし）をコミットハッシュへ解決する */
function resolveBaseRef(state: GitRepoState, ref: string): string | null {
  // HEAD@{N} 形式（reflog参照）
  const reflogMatch = /^HEAD@\{(\d+)\}$/.exec(ref);
  if (reflogMatch) {
    const idx = Number.parseInt(reflogMatch[1], 10);
    return state.reflog[idx]?.hash ?? null;
  }
  if (ref === 'HEAD') {
    return getHeadCommitHash(state);
  }
  if (state.branches[ref]) {
    return state.branches[ref];
  }
  if (state.tags[ref]) {
    return state.tags[ref];
  }
  if (ref.startsWith('origin/')) {
    const remoteBranch = ref.slice('origin/'.length);
    if (state.remoteTracking[remoteBranch]) {
      return state.remoteTracking[remoteBranch];
    }
  }
  if (state.remoteTracking[ref]) {
    return state.remoteTracking[ref];
  }
  if (state.commits[ref]) {
    return ref;
  }
  const matched = Object.keys(state.commits).find((h) => h.startsWith(ref) && ref.length >= 4);
  return matched ?? null;
}

/** ref文字列（HEAD~N / HEAD^ / HEAD@{N} / ブランチ / タグ / origin/* / 短縮ハッシュ）を解決する */
export function resolveRef(state: GitRepoState, rawRef: string): string | null {
  const ref = rawRef.trim();
  if (!ref) return null;

  // ~N や ^ サフィックスを分解（例: HEAD~2, main^, HEAD~1^）
  const splitMatch = /^([^~^]+)([~^].*)?$/.exec(ref);
  if (!splitMatch) return resolveBaseRef(state, ref);

  const base = splitMatch[1];
  const suffix = splitMatch[2] ?? '';
  const resolvedBase = resolveBaseRef(state, base);
  if (!resolvedBase) return null;
  let currentHash: string = resolvedBase;

  if (!suffix) return currentHash;

  const tokenRegex = /(~(\d*)|\^(\d*))/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(suffix)) !== null) {
    const op = m[1];
    if (op.startsWith('~')) {
      const steps = m[2] ? Number.parseInt(m[2], 10) : 1;
      for (let i = 0; i < steps; i++) {
        const parent: string | undefined = state.commits[currentHash]?.parents[0];
        if (!parent) return null;
        currentHash = parent;
      }
    } else if (op.startsWith('^')) {
      const parentIdx = m[3] ? Number.parseInt(m[3], 10) : 1;
      if (parentIdx === 0) continue;
      const parent: string | undefined = state.commits[currentHash]?.parents[parentIdx - 1];
      if (!parent) return null;
      currentHash = parent;
    }
  }
  return currentHash;
}

/** git status 出力を生成 */
export function gitStatus(state: GitRepoState): CommandExecutionResult {
  const st = getWorkingTreeStatus(state);
  const lines: TerminalLine[] = [];

  if (st.branch) {
    lines.push({ text: `On branch ${st.branch}`, tone: 'info' });
  } else {
    lines.push({ text: `HEAD detached at ${shortHash(st.headHash)}`, tone: 'warning' });
  }

  if (st.hasUpstream && st.branch) {
    if (st.ahead === 0 && st.behind === 0) {
      lines.push({ text: `Your branch is up to date with 'origin/${st.branch}'.`, tone: 'muted' });
    } else if (st.ahead > 0 && st.behind === 0) {
      lines.push({
        text: `Your branch is ahead of 'origin/${st.branch}' by ${st.ahead} commit(s).`,
        tone: 'info',
      });
      lines.push({ text: '  (use "git push" to publish your local commits)', tone: 'muted' });
    } else if (st.ahead === 0 && st.behind > 0) {
      lines.push({
        text: `Your branch is behind 'origin/${st.branch}' by ${st.behind} commit(s).`,
        tone: 'warning',
      });
      lines.push({ text: '  (use "git pull" to update your local branch)', tone: 'muted' });
    } else {
      lines.push({
        text: `Your branch and 'origin/${st.branch}' have diverged (${st.ahead} ahead, ${st.behind} behind).`,
        tone: 'warning',
      });
      lines.push({ text: '  (use "git pull" to merge the remote branch into yours)', tone: 'muted' });
    }
  }

  if (state.mergeState) {
    if (st.conflicted.length > 0) {
      lines.push({ text: 'You have unmerged paths.', tone: 'error' });
      lines.push({
        text: '  (コンフリクトをエディタで解消して保存し、"git add <ファイル名>" → "git commit" を実行してください)',
        tone: 'muted',
      });
    } else {
      lines.push({
        text: 'All conflicts fixed but you are still merging.',
        tone: 'success',
      });
      lines.push({ text: '  (use "git commit" to conclude merge)', tone: 'muted' });
    }
  }

  if (st.staged.length > 0) {
    lines.push({ text: '' });
    lines.push({ text: 'Changes to be committed:', tone: 'default' });
    lines.push({ text: '  (use "git restore --staged <file>..." to unstage)', tone: 'muted' });
    for (const item of st.staged) {
      const label =
        item.kind === 'added' ? 'new file:' : item.kind === 'deleted' ? 'deleted:' : 'modified:';
      lines.push({ text: `\t${label.padEnd(11)} ${item.path}`, tone: 'success' });
    }
  }

  if (st.conflicted.length > 0) {
    lines.push({ text: '' });
    lines.push({ text: 'Unmerged paths:', tone: 'error' });
    lines.push({ text: '  (use "git add <file>..." to mark resolution)', tone: 'muted' });
    for (const file of st.conflicted) {
      lines.push({ text: `\tboth modified:   ${file}`, tone: 'error' });
    }
  }

  if (st.unstaged.length > 0) {
    lines.push({ text: '' });
    lines.push({ text: 'Changes not staged for commit:', tone: 'default' });
    lines.push({ text: '  (use "git add <file>..." to update what will be committed)', tone: 'muted' });
    for (const item of st.unstaged) {
      const label = item.kind === 'deleted' ? 'deleted:' : 'modified:';
      lines.push({ text: `\t${label.padEnd(11)} ${item.path}`, tone: 'error' });
    }
  }

  if (st.untracked.length > 0) {
    lines.push({ text: '' });
    lines.push({ text: 'Untracked files:', tone: 'default' });
    lines.push({ text: '  (use "git add <file>..." to include in what will be committed)', tone: 'muted' });
    for (const file of st.untracked) {
      lines.push({ text: `\t${file}`, tone: 'error' });
    }
  }

  if (st.isClean) {
    lines.push({ text: '' });
    lines.push({ text: 'nothing to commit, working tree clean', tone: 'muted' });
  }

  return { state, lines, exitCode: 0, action: 'status' };
}

/** git add 実装 */
export function gitAdd(state: GitRepoState, targets: string[]): CommandExecutionResult {
  if (targets.length === 0) {
    return {
      state,
      lines: [
        { text: 'Nothing specified, nothing added.', tone: 'warning' },
        { text: 'ヒント: "git add ." または "git add <ファイル名>" を実行してください。', tone: 'muted' },
      ],
      exitCode: 1,
      action: 'add',
    };
  }

  const next = cloneRepoState(state);
  const stageAll = targets.some((t) => t === '.' || t === '-A' || t === '--all');
  const targetFiles = stageAll
    ? Array.from(new Set([...Object.keys(next.workingDir), ...Object.keys(next.index)])).sort()
    : targets.map((t) => t.replace(/^\.\//, ''));

  const gitignoreContent = next.workingDir['.gitignore'];
  const unresolvedConflictFiles: string[] = [];
  const missingFiles: string[] = [];
  const ignoredExplicitFiles: string[] = [];
  const stagedNames: string[] = [];

  for (const file of targetFiles) {
    const inWork = next.workingDir[file];
    const inIndex = next.index[file];

    if (inWork === undefined && inIndex === undefined) {
      missingFiles.push(file);
      continue;
    }

    // 未追跡かつ .gitignore 対象ファイルはステージしない
    if (inIndex === undefined && inWork !== undefined && isPathIgnored(file, gitignoreContent)) {
      if (!stageAll) {
        ignoredExplicitFiles.push(file);
      }
      continue;
    }

    // コンフリクト中ファイルにマーカーが残っている場合は安全に案内して止める
    if (
      next.mergeState?.conflictedFiles.includes(file) &&
      inWork !== undefined &&
      hasConflictMarkers(inWork)
    ) {
      unresolvedConflictFiles.push(file);
      continue;
    }

    if (inWork === undefined) {
      delete next.index[file];
      stagedNames.push(file);
    } else if (inWork !== inIndex || next.mergeState?.conflictedFiles.includes(file)) {
      next.index[file] = inWork;
      stagedNames.push(file);
    }

    if (next.mergeState) {
      next.mergeState.conflictedFiles = next.mergeState.conflictedFiles.filter((f) => f !== file);
    }
  }

  if (missingFiles.length > 0) {
    return {
      state,
      lines: missingFiles.map((f) => ({
        text: `fatal: pathspec '${f}' did not match any files`,
        tone: 'error' as const,
      })),
      exitCode: 128,
      action: 'add',
    };
  }

  if (ignoredExplicitFiles.length > 0) {
    return {
      state,
      lines: [
        {
          text: `The following paths are ignored by .gitignore: ${ignoredExplicitFiles.join(', ')}`,
          tone: 'warning',
        },
      ],
      exitCode: 1,
      action: 'add',
    };
  }

  if (unresolvedConflictFiles.length > 0) {
    return {
      state,
      lines: [
        {
          text: `error: ${unresolvedConflictFiles.join(', ')} にコンフリクトマーカー（<<<<<<< / ======= / >>>>>>>）が残っています。`,
          tone: 'error',
        },
        {
          text: 'ヒント: Code タブのエディタでマーカーを削除して内容を統合・保存してから、再度 git add を実行してください。',
          tone: 'warning',
        },
      ],
      exitCode: 1,
      action: 'add',
    };
  }

  const lines: TerminalLine[] = [];
  if (stagedNames.length === 0) {
    lines.push({ text: 'ステージ対象の変更はありませんでした。', tone: 'muted' });
  } else {
    lines.push({
      text: `ステージング完了: ${stagedNames.join(', ')}`,
      tone: 'success',
    });
    if (next.mergeState && next.mergeState.conflictedFiles.length === 0) {
      lines.push({
        text: 'すべてのコンフリクトが解消されました。"git commit -m \\"merge: コンフリクトを解消\\"" でマージを完了できます。',
        tone: 'info',
      });
    }
  }

  return { state: next, lines, exitCode: 0, action: 'add' };
}

/** git restore / git restore --staged / git restore --source=<ref> */
export function gitRestore(
  state: GitRepoState,
  targets: string[],
  staged: boolean,
  sourceRef?: string,
): CommandExecutionResult {
  if (targets.length === 0) {
    return {
      state,
      lines: [{ text: 'error: 復元するファイル名を指定してください（例: git restore README.md）', tone: 'error' }],
      exitCode: 1,
      action: 'restore',
    };
  }

  const next = cloneRepoState(state);
  const headTree = getHeadTree(next);

  // --source=<ref>（または git checkout <ref> -- <file>）による過去コミット/タグからのピンポイント復元
  if (sourceRef) {
    const resolvedHash = resolveRef(next, sourceRef);
    const sourceCommit = resolvedHash ? next.commits[resolvedHash] : undefined;
    if (!resolvedHash || !sourceCommit) {
      return {
        state,
        lines: [{ text: `fatal: invalid reference: ${sourceRef}`, tone: 'error' }],
        exitCode: 128,
        action: 'restore',
      };
    }
    const files = targets.includes('.') ? Object.keys(sourceCommit.tree) : targets;
    for (const file of files) {
      const content = sourceCommit.tree[file];
      if (content === undefined) {
        return {
          state,
          lines: [
            {
              text: `error: pathspec '${file}' did not match any file(s) in '${sourceRef}'`,
              tone: 'error',
            },
          ],
          exitCode: 1,
          action: 'restore',
        };
      }
      if (staged) {
        next.index[file] = content;
      } else {
        next.workingDir[file] = content;
      }
    }
    return {
      state: next,
      lines: [
        {
          text: `${sourceRef} (${shortHash(resolvedHash)}) からファイルを復元しました: ${files.join(', ')}`,
          tone: 'success',
        },
        ...(staged
          ? []
          : [
              {
                text: `ヒント: 復元を記録するには "git add ${files.join(' ')}" → "git commit" を実行してください。`,
                tone: 'muted' as const,
              },
            ]),
      ],
      exitCode: 0,
      action: 'restore',
      meta: { restoredFromRef: sourceRef, commitHash: resolvedHash },
    };
  }

  const files =
    targets.includes('.')
      ? Array.from(new Set([...Object.keys(headTree), ...Object.keys(next.index), ...Object.keys(next.workingDir)]))
      : targets;

  for (const file of files) {
    if (staged) {
      if (headTree[file] === undefined) {
        delete next.index[file];
      } else {
        next.index[file] = headTree[file];
      }
    } else {
      if (next.index[file] === undefined) {
        return {
          state,
          lines: [{ text: `error: pathspec '${file}' did not match any file(s) known to git`, tone: 'error' }],
          exitCode: 1,
          action: 'restore',
        };
      }
      next.workingDir[file] = next.index[file];
    }
  }

  return {
    state: next,
    lines: [
      {
        text: staged
          ? `ステージングを取り消しました: ${targets.join(', ')}`
          : `ワーキングツリーの変更を元に戻しました: ${targets.join(', ')}`,
        tone: 'info',
      },
    ],
    exitCode: 0,
    action: 'restore',
  };
}

/** git commit 実装（-m / -am / --amend 対応） */
export function gitCommit(
  state: GitRepoState,
  message: string,
  author = 'you',
  options: { amend?: boolean; all?: boolean } = {},
): CommandExecutionResult {
  if (state.mergeState && state.mergeState.conflictedFiles.length > 0) {
    return {
      state,
      lines: [
        { text: 'error: Committing is not possible because you have unmerged files.', tone: 'error' },
        {
          text: `未解消ファイル: ${state.mergeState.conflictedFiles.join(', ')}`,
          tone: 'warning',
        },
        {
          text: 'ヒント: エディタでコンフリクトを解消・保存し、git add してから git commit してください。',
          tone: 'muted',
        },
      ],
      exitCode: 128,
      action: 'commit',
    };
  }

  // -a / -am 指定時は追跡済みファイルの変更・削除を自動ステージング
  let workingState = state;
  if (options.all) {
    const preNext = cloneRepoState(state);
    for (const trackedPath of Object.keys(preNext.index)) {
      if (preNext.workingDir[trackedPath] === undefined) {
        delete preNext.index[trackedPath];
      } else {
        preNext.index[trackedPath] = preNext.workingDir[trackedPath];
      }
    }
    workingState = preNext;
  }

  const headHashBefore = getHeadCommitHash(workingState);
  const headCommitBefore = workingState.commits[headHashBefore];
  const effectiveMessage = message.trim() || (options.amend ? headCommitBefore.message : '');

  if (!effectiveMessage) {
    return {
      state,
      lines: [
        { text: 'Aborting commit due to empty commit message.', tone: 'error' },
        { text: 'ヒント: git commit -m "変更内容のメッセージ" のように指定してください。', tone: 'muted' },
      ],
      exitCode: 1,
      action: 'commit',
    };
  }

  // インデックス内にコンフリクトマーカーが残っていないか最終チェック
  for (const [path, content] of Object.entries(workingState.index)) {
    if (hasConflictMarkers(content)) {
      return {
        state,
        lines: [
          {
            text: `error: '${path}' にコンフリクトマーカーが残っているためコミットできません。`,
            tone: 'error',
          },
        ],
        exitCode: 1,
        action: 'commit',
      };
    }
  }

  const st = getWorkingTreeStatus(workingState);
  const isCompletingMerge = workingState.mergeState !== null;

  if (st.staged.length === 0 && !isCompletingMerge && !options.amend) {
    const hints: TerminalLine[] = [
      { text: `On branch ${st.branch ?? 'HEAD'}`, tone: 'muted' },
      { text: 'nothing to commit (変更をステージングしてからコミットしてください)', tone: 'warning' },
    ];
    if (st.unstaged.length > 0 || st.untracked.length > 0) {
      hints.push({
        text: 'ヒント: 先に "git add ." または "git add <ファイル名>" を実行してください。',
        tone: 'info',
      });
    }
    return { state, lines: hints, exitCode: 1, action: 'commit' };
  }

  const next = cloneRepoState(workingState);
  const headHash = getHeadCommitHash(next);
  const parents = options.amend
    ? [...next.commits[headHash].parents]
    : isCompletingMerge
      ? [headHash, next.mergeState!.targetCommitHash]
      : [headHash];

  const timestamp = nextTimestamp(next);
  const tree = { ...next.index };
  const newHash = generateCommitHash(parents, effectiveMessage, tree, next.historyCounter);
  const compareBaseTree =
    options.amend && parents[0]
      ? next.commits[parents[0]]?.tree ?? {}
      : next.commits[headHash].tree;
  const diffs = diffTrees(compareBaseTree, tree);
  const totalAdd = diffs.reduce((acc, d) => acc + d.additions, 0);
  const totalDel = diffs.reduce((acc, d) => acc + d.deletions, 0);

  next.commits[newHash] = {
    hash: newHash,
    parents,
    message: effectiveMessage,
    author,
    timestamp,
    tree,
  };

  if (next.head.type === 'branch') {
    next.branches[next.head.branch] = newHash;
  } else {
    next.head = { type: 'detached', hash: newHash };
  }

  next.mergeState = null;
  recordReflog(
    next,
    newHash,
    options.amend ? 'commit (amend)' : isCompletingMerge ? 'commit (merge)' : 'commit',
    effectiveMessage,
    timestamp,
  );

  const branchLabel = next.head.type === 'branch' ? next.head.branch : 'detached HEAD';
  const lines: TerminalLine[] = [
    { text: `[${branchLabel} ${shortHash(newHash)}] ${effectiveMessage}`, tone: 'success' },
    {
      text: ` ${diffs.length} file(s) changed, ${totalAdd} insertion(s)(+), ${totalDel} deletion(s)(-)`,
      tone: 'muted',
    },
  ];

  return {
    state: next,
    lines,
    exitCode: 0,
    action: 'commit',
    meta: { branch: branchLabel, commitHash: newHash, amended: Boolean(options.amend) },
  };
}

/** ブランチ名バリデーション */
function isValidBranchName(name: string): boolean {
  if (!name || name.startsWith('-') || name.includes('..') || name.includes(' ') || name.endsWith('/')) {
    return false;
  }
  return /^[a-zA-Z0-9._/-]+$/.test(name);
}

/** git branch 実装（一覧 / 作成 / -m改名 / -d安全削除 / -D強制削除） */
export function gitBranch(
  state: GitRepoState,
  args: string[],
): CommandExecutionResult {
  const showAll = args.includes('-a') || args.includes('--all');
  const renameFlagIndex = args.findIndex((a) => a === '-m' || a === '-M');

  if (renameFlagIndex !== -1) {
    const rest = args.filter((_, idx) => idx !== renameFlagIndex && !args[idx].startsWith('-'));
    const current = getCurrentBranch(state);
    let oldName: string;
    let newName: string;
    if (rest.length >= 2) {
      oldName = rest[0];
      newName = rest[1];
    } else if (rest.length === 1 && current) {
      oldName = current;
      newName = rest[0];
    } else {
      return {
        state,
        lines: [{ text: 'usage: git branch -m [<旧ブランチ名>] <新ブランチ名>', tone: 'warning' }],
        exitCode: 128,
        action: 'branch',
      };
    }

    if (!state.branches[oldName]) {
      return {
        state,
        lines: [{ text: `error: refname refs/heads/${oldName} not found`, tone: 'error' }],
        exitCode: 128,
        action: 'branch',
      };
    }
    if (!isValidBranchName(newName)) {
      return {
        state,
        lines: [{ text: `fatal: '${newName}' is not a valid branch name.`, tone: 'error' }],
        exitCode: 128,
        action: 'branch',
      };
    }
    if (oldName !== newName && state.branches[newName] && args[renameFlagIndex] !== '-M') {
      return {
        state,
        lines: [{ text: `fatal: a branch named '${newName}' already exists`, tone: 'error' }],
        exitCode: 128,
        action: 'branch',
      };
    }

    const next = cloneRepoState(state);
    const tipHash = next.branches[oldName];
    delete next.branches[oldName];
    next.branches[newName] = tipHash;
    if (next.head.type === 'branch' && next.head.branch === oldName) {
      next.head = { type: 'branch', branch: newName };
    }
    if (next.previousBranch === oldName) {
      next.previousBranch = newName;
    }
    next.renamedBranches.push({ from: oldName, to: newName });
    recordReflog(next, tipHash, 'branch', `renamed ${oldName} to ${newName}`, nextTimestamp(next));

    return {
      state: next,
      lines: [{ text: `ブランチ名を変更しました: ${oldName} -> ${newName}`, tone: 'success' }],
      exitCode: 0,
      action: 'branch',
      meta: { branch: newName },
    };
  }

  const deleteFlagIndex = args.findIndex((a) => a === '-d' || a === '-D');

  if (deleteFlagIndex !== -1) {
    const forceDelete = args[deleteFlagIndex] === '-D';
    const target = args[deleteFlagIndex + 1];
    if (!target) {
      return {
        state,
        lines: [{ text: 'fatal: 削除するブランチ名を指定してください。', tone: 'error' }],
        exitCode: 128,
        action: 'branch',
      };
    }
    const current = getCurrentBranch(state);
    if (current === target) {
      return {
        state,
        lines: [{ text: `error: Cannot delete branch '${target}' checked out at current HEAD`, tone: 'error' }],
        exitCode: 1,
        action: 'branch',
      };
    }
    if (!state.branches[target]) {
      return {
        state,
        lines: [{ text: `error: branch '${target}' not found.`, tone: 'error' }],
        exitCode: 1,
        action: 'branch',
      };
    }

    // -d（安全削除）の場合は現在のHEADまたはmainへマージ済みか検証する
    if (!forceDelete) {
      const targetHash = state.branches[target];
      const headHash = getHeadCommitHash(state);
      const mainHash = state.branches[state.defaultBranch];
      const mergedIntoHead = isAncestor(state.commits, targetHash, headHash);
      const mergedIntoMain = Boolean(mainHash && isAncestor(state.commits, targetHash, mainHash));
      if (!mergedIntoHead && !mergedIntoMain) {
        return {
          state,
          lines: [
            { text: `error: The branch '${target}' is not fully merged.`, tone: 'error' },
            {
              text: `If you are sure you want to delete it, run 'git branch -D ${target}'.`,
              tone: 'warning',
            },
          ],
          exitCode: 1,
          action: 'branch',
        };
      }
    }

    const next = cloneRepoState(state);
    const oldHash = shortHash(next.branches[target]);
    delete next.branches[target];
    if (!next.deletedBranches.includes(target)) {
      next.deletedBranches.push(target);
    }
    return {
      state: next,
      lines: [{ text: `Deleted branch ${target} (was ${oldHash}).`, tone: 'success' }],
      exitCode: 0,
      action: 'branch',
      meta: { branch: target },
    };
  }

  const positional = args.filter((a) => !a.startsWith('-'));
  if (positional.length === 0) {
    const current = getCurrentBranch(state);
    const lines: TerminalLine[] = [];
    for (const name of Object.keys(state.branches).sort()) {
      if (name === current) {
        lines.push({ text: `* ${name}`, tone: 'success' });
      } else {
        lines.push({ text: `  ${name}`, tone: 'default' });
      }
    }
    if (showAll) {
      for (const rName of Object.keys(state.remoteTracking).sort()) {
        lines.push({ text: `  remotes/origin/${rName}`, tone: 'error' });
      }
    }
    return { state, lines, exitCode: 0, action: 'branch' };
  }

  const newBranch = positional[0];
  if (!isValidBranchName(newBranch)) {
    return {
      state,
      lines: [{ text: `fatal: '${newBranch}' is not a valid branch name.`, tone: 'error' }],
      exitCode: 128,
      action: 'branch',
    };
  }
  if (state.branches[newBranch]) {
    return {
      state,
      lines: [{ text: `fatal: a branch named '${newBranch}' already exists`, tone: 'error' }],
      exitCode: 128,
      action: 'branch',
    };
  }

  const next = cloneRepoState(state);
  next.branches[newBranch] = getHeadCommitHash(next);
  return {
    state: next,
    lines: [{ text: `ブランチ '${newBranch}' を作成しました。`, tone: 'success' }],
    exitCode: 0,
    action: 'branch',
    meta: { branch: newBranch },
  };
}

/** git switch / git checkout 実装（-直前ブランチ復帰・--detach・startPoint指定ブランチ作成対応） */
export function gitSwitch(
  state: GitRepoState,
  branchName: string,
  createNew: boolean,
  options: { detach?: boolean; startPoint?: string } = {},
): CommandExecutionResult {
  if (!branchName) {
    return {
      state,
      lines: [{ text: 'fatal: 切り替え先のブランチ名を指定してください。', tone: 'error' }],
      exitCode: 128,
      action: 'switch',
    };
  }

  if (state.mergeState) {
    return {
      state,
      lines: [
        { text: 'error: マージ処理中のためブランチを切り替えられません。先にコンフリクトを解消してコミットしてください。', tone: 'error' },
      ],
      exitCode: 1,
      action: 'switch',
    };
  }

  // git switch - / git checkout - で直前ブランチへ戻る
  let resolvedTarget = branchName;
  if (!createNew && branchName === '-') {
    if (!state.previousBranch || !state.branches[state.previousBranch]) {
      return {
        state,
        lines: [{ text: 'fatal: invalid reference: -（直前に切り替えたブランチ履歴がありません）', tone: 'error' }],
        exitCode: 128,
        action: 'switch',
      };
    }
    resolvedTarget = state.previousBranch;
  }

  const next = cloneRepoState(state);
  const currentBranch = getCurrentBranch(next);

  if (createNew) {
    if (!isValidBranchName(resolvedTarget)) {
      return {
        state,
        lines: [{ text: `fatal: '${resolvedTarget}' is not a valid branch name.`, tone: 'error' }],
        exitCode: 128,
        action: 'switch',
      };
    }
    if (next.branches[resolvedTarget]) {
      return {
        state,
        lines: [{ text: `fatal: a branch named '${resolvedTarget}' already exists`, tone: 'error' }],
        exitCode: 128,
        action: 'switch',
      };
    }

    let baseHash = getHeadCommitHash(next);
    if (options.startPoint) {
      const resolvedStart = resolveRef(next, options.startPoint);
      const startCommit = resolvedStart ? next.commits[resolvedStart] : undefined;
      if (!resolvedStart || !startCommit) {
        return {
          state,
          lines: [{ text: `fatal: invalid reference: ${options.startPoint}`, tone: 'error' }],
          exitCode: 128,
          action: 'switch',
        };
      }
      const st = getWorkingTreeStatus(next);
      if (st.staged.length > 0 || st.unstaged.length > 0) {
        return {
          state,
          lines: [
            {
              text: 'error: 未コミットの変更があるため別コミットからブランチを作成できません。先に stash またはコミットしてください。',
              tone: 'error',
            },
          ],
          exitCode: 1,
          action: 'switch',
        };
      }
      baseHash = resolvedStart;
      next.index = { ...startCommit.tree };
      next.workingDir = { ...startCommit.tree };
    }

    next.branches[resolvedTarget] = baseHash;
    if (currentBranch) next.previousBranch = currentBranch;
    next.head = { type: 'branch', branch: resolvedTarget };
    recordReflog(
      next,
      baseHash,
      options.startPoint ? `checkout: moving to ${resolvedTarget}` : 'checkout',
      options.startPoint
        ? `created branch '${resolvedTarget}' at ${options.startPoint}`
        : `created branch '${resolvedTarget}'`,
      nextTimestamp(next),
    );
    return {
      state: next,
      lines: [
        {
          text: options.startPoint
            ? `Switched to a new branch '${resolvedTarget}' (at ${shortHash(baseHash)})`
            : `Switched to a new branch '${resolvedTarget}'`,
          tone: 'success',
        },
      ],
      exitCode: 0,
      action: 'switch',
      meta: { branch: resolvedTarget, commitHash: baseHash },
    };
  }

  // デタッチドHEADチェックアウト（git switch --detach <ref> / git checkout <sha|tag>）
  if (options.detach) {
    const targetHash = resolveRef(next, resolvedTarget);
    const targetCommit = targetHash ? next.commits[targetHash] : undefined;
    if (!targetHash || !targetCommit) {
      return {
        state,
        lines: [{ text: `fatal: invalid reference: ${resolvedTarget}`, tone: 'error' }],
        exitCode: 128,
        action: 'switch',
      };
    }
    const st = getWorkingTreeStatus(next);
    if (st.staged.length > 0 || st.unstaged.length > 0) {
      return {
        state,
        lines: [
          { text: 'error: 未コミットの変更があるため detached HEAD へ切り替えできません。', tone: 'error' },
        ],
        exitCode: 1,
        action: 'switch',
      };
    }
    if (currentBranch) next.previousBranch = currentBranch;
    next.head = { type: 'detached', hash: targetHash };
    next.index = { ...targetCommit.tree };
    next.workingDir = { ...targetCommit.tree };
    recordReflog(
      next,
      targetHash,
      'checkout',
      `moving from ${currentBranch ?? 'HEAD'} to ${resolvedTarget}`,
      nextTimestamp(next),
    );
    return {
      state: next,
      lines: [
        { text: `Note: switching to '${resolvedTarget}'. You are in 'detached HEAD' state.`, tone: 'warning' },
        { text: `HEAD is now at ${shortHash(targetHash)} ${targetCommit.message}`, tone: 'info' },
      ],
      exitCode: 0,
      action: 'switch',
      meta: { commitHash: targetHash },
    };
  }

  // ローカルに無くてリモート追跡ブランチがある場合は自動でトラッキングブランチを作成
  let createdTracking = false;
  if (!next.branches[resolvedTarget] && next.remoteTracking[resolvedTarget]) {
    next.branches[resolvedTarget] = next.remoteTracking[resolvedTarget];
    createdTracking = true;
  }

  if (!next.branches[resolvedTarget]) {
    return {
      state,
      lines: [
        { text: `fatal: invalid reference: ${resolvedTarget}`, tone: 'error' },
        { text: `ヒント: 新規作成する場合は "git switch -c ${resolvedTarget}" を使用してください。`, tone: 'muted' },
      ],
      exitCode: 128,
      action: 'switch',
    };
  }

  if (currentBranch === resolvedTarget) {
    return {
      state,
      lines: [{ text: `Already on '${resolvedTarget}'`, tone: 'muted' }],
      exitCode: 0,
      action: 'switch',
      meta: { branch: resolvedTarget },
    };
  }

  const currentTree = getHeadTree(next);
  const targetHash = next.branches[resolvedTarget];
  const targetTree = next.commits[targetHash]?.tree ?? {};

  // 未コミット変更が切り替え先で上書きされる場合は安全にブロック
  const st = getWorkingTreeStatus(next);
  const dirtyFiles = new Set([
    ...st.staged.map((s) => s.path),
    ...st.unstaged.map((s) => s.path),
  ]);
  const overwritten: string[] = [];
  for (const file of dirtyFiles) {
    if (currentTree[file] !== targetTree[file]) {
      overwritten.push(file);
    }
  }
  if (overwritten.length > 0) {
    return {
      state,
      lines: [
        { text: 'error: Your local changes to the following files would be overwritten by checkout:', tone: 'error' },
        ...overwritten.map((f) => ({ text: `\t${f}`, tone: 'warning' as const })),
        { text: 'Please commit your changes or restore them before you switch branches.', tone: 'muted' },
      ],
      exitCode: 1,
      action: 'switch',
    };
  }

  // ターゲットツリーへ切り替えつつ、衝突しない未追跡・未変更ファイルのみ保持
  const nextWorking: Record<string, string> = { ...targetTree };
  for (const u of st.untracked) {
    if (nextWorking[u] === undefined) {
      nextWorking[u] = next.workingDir[u];
    }
  }
  for (const dirty of dirtyFiles) {
    if (next.workingDir[dirty] !== undefined) {
      nextWorking[dirty] = next.workingDir[dirty];
    }
  }

  const nextIndex: Record<string, string> = { ...targetTree };
  for (const s of st.staged) {
    if (next.index[s.path] !== undefined) {
      nextIndex[s.path] = next.index[s.path];
    }
  }

  if (currentBranch) next.previousBranch = currentBranch;
  next.head = { type: 'branch', branch: resolvedTarget };
  next.index = nextIndex;
  next.workingDir = nextWorking;
  recordReflog(
    next,
    targetHash,
    'checkout',
    `moving from ${currentBranch ?? 'HEAD'} to ${resolvedTarget}`,
    nextTimestamp(next),
  );

  const lines: TerminalLine[] = [];
  if (createdTracking) {
    lines.push({
      text: `branch '${resolvedTarget}' set up to track 'origin/${resolvedTarget}'.`,
      tone: 'info',
    });
  }
  lines.push({ text: `Switched to branch '${resolvedTarget}'`, tone: 'success' });

  return {
    state: next,
    lines,
    exitCode: 0,
    action: 'switch',
    meta: { branch: resolvedTarget },
  };
}

/** git merge 実装（Fast-Forward / 3-wayマージ / --squash / --no-ff / コンフリクト発生） */
export function gitMerge(
  state: GitRepoState,
  targetRef: string,
  author = 'you',
  options: { squash?: boolean; noFf?: boolean } = {},
): CommandExecutionResult {
  if (!targetRef) {
    return {
      state,
      lines: [{ text: 'fatal: マージ元のブランチ名を指定してください（例: git merge feature/login）', tone: 'error' }],
      exitCode: 128,
      action: 'merge',
    };
  }

  if (state.mergeState) {
    return {
      state,
      lines: [{ text: 'error: Merging is not possible because you have unmerged files.', tone: 'error' }],
      exitCode: 128,
      action: 'merge',
    };
  }

  const st = getWorkingTreeStatus(state);
  if (st.staged.length > 0 || st.unstaged.length > 0) {
    return {
      state,
      lines: [
        { text: 'error: 未コミットの変更があるためマージできません。先に commit または restore してください。', tone: 'error' },
      ],
      exitCode: 1,
      action: 'merge',
    };
  }

  const targetHash = resolveRef(state, targetRef);
  if (!targetHash) {
    return {
      state,
      lines: [{ text: `merge: ${targetRef} - not something we can merge`, tone: 'error' }],
      exitCode: 1,
      action: 'merge',
    };
  }

  const headHash = getHeadCommitHash(state);
  if (headHash === targetHash || isAncestor(state.commits, targetHash, headHash)) {
    return {
      state,
      lines: [{ text: 'Already up to date.', tone: 'muted' }],
      exitCode: 0,
      action: 'merge',
    };
  }

  const next = cloneRepoState(state);
  const currentBranch = getCurrentBranch(next);

  // Fast-Forward 判定（--no-ff や --squash が指定されていない場合のみ）
  if (!options.noFf && !options.squash && isAncestor(next.commits, headHash, targetHash)) {
    const targetTree = { ...next.commits[targetHash].tree };
    const diffs = diffTrees(next.commits[headHash].tree, targetTree);
    if (next.head.type === 'branch') {
      next.branches[next.head.branch] = targetHash;
    } else {
      next.head = { type: 'detached', hash: targetHash };
    }
    next.index = { ...targetTree };
    next.workingDir = { ...targetTree };
    recordReflog(
      next,
      targetHash,
      'merge',
      `${targetRef}: Fast-forward`,
      nextTimestamp(next),
    );

    const lines: TerminalLine[] = [
      { text: `Updating ${shortHash(headHash)}..${shortHash(targetHash)}`, tone: 'info' },
      { text: 'Fast-forward', tone: 'success' },
      ...diffs.map((d) => ({
        text: ` ${d.filePath} | +${d.additions} -${d.deletions}`,
        tone: 'muted' as const,
      })),
    ];

    return {
      state: next,
      lines,
      exitCode: 0,
      action: 'merge',
      meta: { branch: currentBranch ?? 'HEAD', commitHash: targetHash, hadConflict: false },
    };
  }

  // 3-way マージ（または --squash / --no-ff 統合）
  const baseHash = findMergeBase(next.commits, headHash, targetHash);
  const baseTree = baseHash ? next.commits[baseHash].tree : {};
  const oursTree = next.commits[headHash].tree;
  const theirsTree = next.commits[targetHash].tree;

  const allPaths = Array.from(
    new Set([...Object.keys(baseTree), ...Object.keys(oursTree), ...Object.keys(theirsTree)]),
  ).sort();

  const mergedTree: Record<string, string> = {};
  const conflictedFiles: string[] = [];
  const lines: TerminalLine[] = [];

  for (const path of allPaths) {
    const baseVal = baseTree[path];
    const oursVal = oursTree[path];
    const theirsVal = theirsTree[path];

    if (oursVal === theirsVal) {
      if (oursVal !== undefined) mergedTree[path] = oursVal;
      continue;
    }
    if (oursVal === baseVal) {
      if (theirsVal !== undefined) mergedTree[path] = theirsVal;
      continue;
    }
    if (theirsVal === baseVal) {
      if (oursVal !== undefined) mergedTree[path] = oursVal;
      continue;
    }

    // 双方で変更あり
    lines.push({ text: `Auto-merging ${path}`, tone: 'muted' });
    const mergeRes = threeWayMergeText(
      baseVal ?? '',
      oursVal ?? '',
      theirsVal ?? '',
      'HEAD',
      targetRef,
    );
    mergedTree[path] = mergeRes.merged;
    if (mergeRes.hasConflict) {
      conflictedFiles.push(path);
      lines.push({
        text: `CONFLICT (content): Merge conflict in ${path}`,
        tone: 'error',
      });
    }
  }

  if (conflictedFiles.length > 0) {
    next.workingDir = { ...mergedTree };
    const nextIndex = { ...mergedTree };
    for (const cf of conflictedFiles) {
      if (oursTree[cf] !== undefined) {
        nextIndex[cf] = oursTree[cf];
      }
    }
    next.index = nextIndex;
    next.mergeState = {
      targetRef,
      targetCommitHash: targetHash,
      conflictedFiles,
    };
    next.conflictsEncountered += 1;

    lines.push({
      text: 'Automatic merge failed; fix conflicts and then commit the result.',
      tone: 'error',
    });
    lines.push({
      text: 'ヒント: Code タブで赤い「競合」ファイルを開き、<<<<<<< / ======= / >>>>>>> を整理して保存後、git add → git commit を実行してください。',
      tone: 'warning',
    });

    return {
      state: next,
      lines,
      exitCode: 1,
      action: 'merge',
      meta: { branch: currentBranch ?? 'HEAD', hadConflict: true },
    };
  }

  // --squash: コミットせずインデックスとワーキングツリーへ集約して停止する
  if (options.squash) {
    const diffs = diffTrees(oursTree, mergedTree);
    next.index = { ...mergedTree };
    next.workingDir = { ...mergedTree };
    lines.push({ text: 'Squash commit -- not updating HEAD', tone: 'info' });
    lines.push({
      text: 'Automatic squash went well; stopped before committing as requested',
      tone: 'success',
    });
    for (const d of diffs) {
      lines.push({
        text: ` ${d.filePath} | +${d.additions} -${d.deletions}`,
        tone: 'muted',
      });
    }
    lines.push({
      text: 'ヒント: すべての変更がステージ済みです。"git commit -m \\"...\\"" で1つのコミットにまとめましょう。',
      tone: 'info',
    });
    return {
      state: next,
      lines,
      exitCode: 0,
      action: 'merge',
      meta: { branch: currentBranch ?? 'HEAD', hadConflict: false, squashMerged: true },
    };
  }

  // クリーンな3-way（または --no-ff）マージコミットを作成
  const mergeMsg = `Merge ${targetRef} into ${currentBranch ?? 'HEAD'}`;
  const timestamp = nextTimestamp(next);
  const parents = [headHash, targetHash];
  const mergeHash = generateCommitHash(parents, mergeMsg, mergedTree, next.historyCounter);

  next.commits[mergeHash] = {
    hash: mergeHash,
    parents,
    message: mergeMsg,
    author,
    timestamp,
    tree: { ...mergedTree },
  };
  if (next.head.type === 'branch') {
    next.branches[next.head.branch] = mergeHash;
  } else {
    next.head = { type: 'detached', hash: mergeHash };
  }
  next.index = { ...mergedTree };
  next.workingDir = { ...mergedTree };
  recordReflog(next, mergeHash, 'merge', mergeMsg, timestamp);

  lines.push({ text: `Merge made by the 'ort' strategy.`, tone: 'success' });
  lines.push({ text: `[${currentBranch ?? 'HEAD'} ${shortHash(mergeHash)}] ${mergeMsg}`, tone: 'info' });

  return {
    state: next,
    lines,
    exitCode: 0,
    action: 'merge',
    meta: { branch: currentBranch ?? 'HEAD', commitHash: mergeHash, hadConflict: false },
  };
}

/** git fetch 実装 */
export function gitFetch(state: GitRepoState, remoteName = 'origin'): CommandExecutionResult {
  if (remoteName !== 'origin') {
    return {
      state,
      lines: [{ text: `fatal: '${remoteName}' does not appear to be a git repository`, tone: 'error' }],
      exitCode: 128,
      action: 'fetch',
    };
  }

  const next = cloneRepoState(state);
  const lines: TerminalLine[] = [];
  let updated = 0;

  for (const [branch, remoteHash] of Object.entries(next.remote.branches)) {
    copyReachableCommits(next.remote.commits, next.commits, remoteHash);
    const prevHash = next.remoteTracking[branch];
    if (prevHash !== remoteHash) {
      next.remoteTracking[branch] = remoteHash;
      updated++;
      if (!prevHash) {
        lines.push({
          text: ` * [new branch]      ${branch} -> origin/${branch}`,
          tone: 'info',
        });
      } else {
        lines.push({
          text: `   ${shortHash(prevHash)}..${shortHash(remoteHash)}  ${branch} -> origin/${branch}`,
          tone: 'info',
        });
      }
    }
  }

  for (const [tag, remoteHash] of Object.entries(next.remote.tags)) {
    copyReachableCommits(next.remote.commits, next.commits, remoteHash);
    if (next.tags[tag] !== remoteHash) {
      next.tags[tag] = remoteHash;
      updated++;
      lines.push({
        text: ` * [new tag]         ${tag} -> ${tag}`,
        tone: 'info',
      });
    }
  }

  if (updated === 0) {
    lines.push({ text: 'From origin (最新の状態です)', tone: 'muted' });
  } else {
    lines.unshift({
      text: `From https://github.com/${next.owner}/${next.repoName}`,
      tone: 'muted',
    });
  }

  return { state: next, lines, exitCode: 0, action: 'fetch' };
}

/** git pull 実装（fetch + merge） */
export function gitPull(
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

  const mergeRes = gitMerge(fetchRes.state, `origin/${targetBranch}`, author);
  return {
    state: mergeRes.state,
    lines: [...fetchRes.lines, ...mergeRes.lines],
    exitCode: mergeRes.exitCode,
    action: 'pull',
    meta: mergeRes.meta,
  };
}

/** git push 実装（通常ブランチPush / 単一タグPush / --tags / --force / --force-with-lease / --delete 対応） */
export function gitPush(
  state: GitRepoState,
  remoteName = 'origin',
  refArg?: string,
  setUpstream = false,
  pushTags = false,
  options: { force?: boolean; forceWithLease?: boolean; deleteBranch?: string } = {},
): CommandExecutionResult {
  if (remoteName !== 'origin') {
    return {
      state,
      lines: [{ text: `fatal: '${remoteName}' does not appear to be a git repository`, tone: 'error' }],
      exitCode: 128,
      action: 'push',
    };
  }

  // --delete <branch> または :<branch> によるリモートブランチ削除
  if (options.deleteBranch) {
    const delName = options.deleteBranch;
    if (delName === state.defaultBranch) {
      return {
        state,
        lines: [
          {
            text: `error: remote rejected deletion of default branch '${delName}'（保護されたデフォルトブランチは削除できません）`,
            tone: 'error',
          },
        ],
        exitCode: 1,
        action: 'push',
      };
    }
    if (!state.remote.branches[delName]) {
      return {
        state,
        lines: [{ text: `error: unable to delete '${delName}': remote ref does not exist`, tone: 'error' }],
        exitCode: 1,
        action: 'push',
      };
    }
    const next = cloneRepoState(state);
    delete next.remote.branches[delName];
    delete next.remoteTracking[delName];
    if (!next.deletedRemoteBranches.includes(delName)) {
      next.deletedRemoteBranches.push(delName);
    }
    return {
      state: next,
      lines: [
        { text: `To https://github.com/${next.owner}/${next.repoName}.git`, tone: 'muted' },
        { text: ` - [deleted]         ${delName}`, tone: 'success' },
      ],
      exitCode: 0,
      action: 'push',
      meta: { deletedRemoteBranch: delName },
    };
  }

  // --tags 指定時: ローカルの全タグをリモートへ送信する
  if (pushTags) {
    const tagEntries = Object.entries(state.tags);
    if (tagEntries.length === 0) {
      return {
        state,
        lines: [{ text: '送信するローカルタグがありません。先に "git tag v1.0.0" 等でタグを作成してください。', tone: 'muted' }],
        exitCode: 0,
        action: 'push',
      };
    }
    const next = cloneRepoState(state);
    const lines: TerminalLine[] = [
      { text: `To https://github.com/${next.owner}/${next.repoName}.git`, tone: 'muted' },
    ];
    let pushedCount = 0;
    let lastTag = '';
    for (const [tag, hash] of tagEntries) {
      if (next.remote.tags[tag] === hash) continue;
      copyReachableCommits(next.commits, next.remote.commits, hash);
      next.remote.tags[tag] = hash;
      pushedCount++;
      lastTag = tag;
      lines.push({ text: ` * [new tag]         ${tag} -> ${tag}`, tone: 'success' });
    }
    if (pushedCount === 0) {
      return {
        state,
        lines: [{ text: 'Everything up-to-date', tone: 'muted' }],
        exitCode: 0,
        action: 'push',
      };
    }
    return {
      state: next,
      lines,
      exitCode: 0,
      action: 'push',
      meta: { tag: lastTag },
    };
  }

  // 引数がローカルタグ名と一致する場合は単一タグPushとして処理
  if (refArg && !state.branches[refArg] && state.tags[refArg]) {
    const tagHash = state.tags[refArg];
    if (state.remote.tags[refArg] === tagHash) {
      return {
        state,
        lines: [{ text: 'Everything up-to-date', tone: 'muted' }],
        exitCode: 0,
        action: 'push',
        meta: { tag: refArg, commitHash: tagHash },
      };
    }
    const next = cloneRepoState(state);
    copyReachableCommits(next.commits, next.remote.commits, tagHash);
    next.remote.tags[refArg] = tagHash;
    return {
      state: next,
      lines: [
        { text: `To https://github.com/${next.owner}/${next.repoName}.git`, tone: 'muted' },
        { text: ` * [new tag]         ${refArg} -> ${refArg}`, tone: 'success' },
      ],
      exitCode: 0,
      action: 'push',
      meta: { tag: refArg, commitHash: tagHash },
    };
  }

  const branch = refArg ?? getCurrentBranch(state);
  if (!branch) {
    return {
      state,
      lines: [{ text: 'fatal: You are not currently on a branch.', tone: 'error' }],
      exitCode: 128,
      action: 'push',
    };
  }

  const localHash = state.branches[branch];
  if (!localHash) {
    return {
      state,
      lines: [{ text: `error: src refspec ${branch} does not match any`, tone: 'error' }],
      exitCode: 1,
      action: 'push',
    };
  }

  const remoteHash = state.remote.branches[branch];
  if (remoteHash === localHash) {
    return {
      state,
      lines: [{ text: 'Everything up-to-date', tone: 'muted' }],
      exitCode: 0,
      action: 'push',
      meta: { branch, commitHash: localHash },
    };
  }

  let didForceUpdate = false;
  let usedForceWithLease = false;

  // リモート側に自分のローカルに無いコミットがある場合は non-fast-forward 判定
  if (remoteHash) {
    const mergedCommits = { ...state.remote.commits, ...state.commits };
    if (!isAncestor(mergedCommits, remoteHash, localHash)) {
      if (options.forceWithLease) {
        const expectedTracking = state.remoteTracking[branch];
        if (expectedTracking !== remoteHash) {
          return {
            state,
            lines: [
              { text: `To https://github.com/${state.owner}/${state.repoName}.git`, tone: 'muted' },
              { text: ` ! [rejected]        ${branch} -> ${branch} (stale info)`, tone: 'error' },
              {
                text: 'hint: リモートブランチが他の変更で更新されています（lease不一致）。先に "git fetch" で最新を確認してください。',
                tone: 'warning',
              },
            ],
            exitCode: 1,
            action: 'push',
          };
        }
        didForceUpdate = true;
        usedForceWithLease = true;
      } else if (options.force) {
        didForceUpdate = true;
      } else {
        return {
          state,
          lines: [
            { text: `To https://github.com/${state.owner}/${state.repoName}.git`, tone: 'muted' },
            { text: ` ! [rejected]        ${branch} -> ${branch} (fetch first)`, tone: 'error' },
            { text: 'error: failed to push some refs to origin', tone: 'error' },
            {
              text:
                branch === state.defaultBranch
                  ? `hint: リモートに新しい変更があります。先に "git pull origin ${branch}" を実行してください。`
                  : `hint: 履歴が分岐または rebase されています。作業ブランチを更新するには "git push --force-with-lease origin ${branch}"（または "git pull origin ${branch}"）を使用してください。`,
              tone: 'warning',
            },
          ],
          exitCode: 1,
          action: 'push',
        };
      }
    }
  }

  const next = cloneRepoState(state);
  copyReachableCommits(next.commits, next.remote.commits, localHash);
  next.remote.branches[branch] = localHash;
  next.remoteTracking[branch] = localHash;
  if (didForceUpdate && !next.forcePushedBranches.includes(branch)) {
    next.forcePushedBranches.push(branch);
  }

  // 該当ブランチのOpenなPRがあれば「追加コミットPush」イベントをタイムラインに追記
  const openPr = next.remote.pullRequests.find(
    (pr) => pr.status === 'open' && pr.headBranch === branch,
  );
  if (openPr) {
    const headCommit = next.commits[localHash];
    openPr.events.push({
      id: `evt-${next.historyCounter}-${openPr.events.length + 1}`,
      type: 'commit_pushed',
      author: headCommit.author,
      authorRole: '開発者',
      body: didForceUpdate
        ? `履歴を整理して強制Push（${usedForceWithLease ? '--force-with-lease' : '--force'}）しました: ${headCommit.message}`
        : `新しいコミットを Push しました: ${headCommit.message}`,
      timestamp: nextTimestamp(next),
      commitHash: localHash,
    });
  }

  const lines: TerminalLine[] = [
    { text: `To https://github.com/${next.owner}/${next.repoName}.git`, tone: 'muted' },
    remoteHash
      ? didForceUpdate
        ? {
            text: ` + ${shortHash(remoteHash)}...${shortHash(localHash)} ${branch} -> ${branch} (forced update)`,
            tone: 'warning',
          }
        : {
            text: `   ${shortHash(remoteHash)}..${shortHash(localHash)}  ${branch} -> ${branch}`,
            tone: 'success',
          }
      : { text: ` * [new branch]      ${branch} -> ${branch}`, tone: 'success' },
  ];

  if (setUpstream) {
    lines.push({
      text: `branch '${branch}' set up to track 'origin/${branch}'.`,
      tone: 'info',
    });
  }

  return {
    state: next,
    lines,
    exitCode: 0,
    action: 'push',
    meta: {
      branch,
      commitHash: localHash,
      forcePush: didForceUpdate,
      forceWithLease: usedForceWithLease,
    },
  };
}

/** git diff / git diff --staged / git diff --stat / git diff <refA> <refB> 実装 */
export function gitDiff(
  state: GitRepoState,
  staged: boolean,
  options: { refA?: string; refB?: string; filePath?: string; stat?: boolean } = {},
): CommandExecutionResult {
  let diffs: FileDiff[];
  if (options.refA && options.refB) {
    const hashA = resolveRef(state, options.refA);
    const hashB = resolveRef(state, options.refB);
    if (!hashA || !hashB) {
      return {
        state,
        lines: [{ text: `fatal: bad revision '${!hashA ? options.refA : options.refB}'`, tone: 'error' }],
        exitCode: 128,
        action: 'diff',
      };
    }
    diffs = diffTrees(state.commits[hashA]?.tree ?? {}, state.commits[hashB]?.tree ?? {});
  } else {
    diffs = staged
      ? diffTrees(getHeadTree(state), state.index)
      : diffTrees(state.index, state.workingDir);
  }

  if (options.filePath) {
    diffs = diffs.filter((d) => d.filePath === options.filePath);
  }

  if (diffs.length === 0) {
    return {
      state,
      lines: [
        {
          text: staged ? '(ステージ済みの差分はありません)' : '(差分はありません)',
          tone: 'muted',
        },
      ],
      exitCode: 0,
      action: 'diff',
    };
  }

  if (options.stat) {
    const lines: TerminalLine[] = [];
    let totalAdd = 0;
    let totalDel = 0;
    for (const d of diffs) {
      totalAdd += d.additions;
      totalDel += d.deletions;
      const total = d.additions + d.deletions;
      const plusBar = '+'.repeat(Math.min(12, d.additions));
      const minusBar = '-'.repeat(Math.min(12, d.deletions));
      lines.push({
        text: ` ${d.filePath.padEnd(24, ' ')} | ${String(total).padStart(3, ' ')} ${plusBar}${minusBar}`,
        tone: d.additions >= d.deletions ? 'diff-add' : 'diff-del',
      });
    }
    lines.push({
      text: ` ${diffs.length} file(s) changed, ${totalAdd} insertion(s)(+), ${totalDel} deletion(s)(-)`,
      tone: 'muted',
    });
    return { state, lines, exitCode: 0, action: 'diff' };
  }

  const lines: TerminalLine[] = [];
  for (const fileDiff of diffs) {
    lines.push({
      text: `diff --git a/${fileDiff.filePath} b/${fileDiff.filePath}`,
      tone: 'info',
    });
    lines.push({ text: `--- a/${fileDiff.filePath}`, tone: 'muted' });
    lines.push({ text: `+++ b/${fileDiff.filePath}`, tone: 'muted' });
    for (const hunk of fileDiff.hunks) {
      lines.push({ text: hunk.header, tone: 'diff-hunk' });
      for (const l of hunk.lines) {
        if (l.type === 'add') {
          lines.push({ text: `+${l.content}`, tone: 'diff-add' });
        } else if (l.type === 'del') {
          lines.push({ text: `-${l.content}`, tone: 'diff-del' });
        } else {
          lines.push({ text: ` ${l.content}`, tone: 'default' });
        }
      }
    }
  }

  return { state, lines, exitCode: 0, action: 'diff' };
}

/** コミットハッシュに付いているrefラベル（HEAD -> main, origin/main, tag等）を収集 */
export function getRefsByCommit(state: GitRepoState): Map<string, string[]> {
  const map = new Map<string, string[]>();
  const pushRef = (hash: string, label: string) => {
    const arr = map.get(hash) ?? [];
    arr.push(label);
    map.set(hash, arr);
  };

  const currentBranch = getCurrentBranch(state);
  const headHash = getHeadCommitHash(state);
  if (currentBranch) {
    pushRef(headHash, `HEAD -> ${currentBranch}`);
  } else {
    pushRef(headHash, 'HEAD');
  }

  for (const [b, h] of Object.entries(state.branches).sort()) {
    if (b === currentBranch) continue;
    pushRef(h, b);
  }
  for (const [b, h] of Object.entries(state.remoteTracking).sort()) {
    pushRef(h, `origin/${b}`);
  }
  for (const [t, h] of Object.entries(state.tags).sort()) {
    pushRef(h, `tag: ${t}`);
  }
  return map;
}

/** git log 実装（--oneline / --all / --graph / --stat / --grep / --author / -n 対応） */
export function gitLog(
  state: GitRepoState,
  options: {
    oneline?: boolean;
    all?: boolean;
    graph?: boolean;
    stat?: boolean;
    limit?: number;
    grep?: string;
    author?: string;
  } = {},
): CommandExecutionResult {
  const startHashes = options.all
    ? [
        getHeadCommitHash(state),
        ...Object.values(state.branches),
        ...Object.values(state.remoteTracking),
      ]
    : [getHeadCommitHash(state)];

  let allCommits = collectCommitsSorted(state.commits, startHashes);
  if (options.grep) {
    const q = options.grep.toLowerCase();
    allCommits = allCommits.filter((c) => c.message.toLowerCase().includes(q));
  }
  if (options.author) {
    const a = options.author.toLowerCase();
    allCommits = allCommits.filter((c) => c.author.toLowerCase().includes(a));
  }

  const commits = options.limit ? allCommits.slice(0, options.limit) : allCommits;
  if (commits.length === 0) {
    return {
      state,
      lines: [{ text: '(条件に一致するコミットはありません)', tone: 'muted' }],
      exitCode: 0,
      action: 'log',
    };
  }

  const refsMap = getRefsByCommit(state);
  const lines: TerminalLine[] = [];

  for (const commit of commits) {
    const refs = refsMap.get(commit.hash) ?? [];
    const refText = refs.length > 0 ? ` (${refs.join(', ')})` : '';
    const prefix = options.graph ? (commit.parents.length > 1 ? '*─┐ ' : '*   ') : '';

    if (options.oneline) {
      lines.push({
        text: `${prefix}${shortHash(commit.hash)}${refText} ${commit.message}`,
        tone: refs.length > 0 ? 'info' : 'default',
      });
    } else {
      lines.push({
        text: `${prefix}commit ${commit.hash}${refText}`,
        tone: 'warning',
      });
      if (commit.parents.length > 1) {
        lines.push({
          text: `Merge: ${commit.parents.map((p) => shortHash(p)).join(' ')}`,
          tone: 'muted',
        });
      }
      lines.push({ text: `Author: ${commit.author}`, tone: 'muted' });
      lines.push({ text: '' });
      lines.push({ text: `    ${commit.message}`, tone: 'default' });
      if (options.stat) {
        const parentTree = commit.parents[0] ? state.commits[commit.parents[0]]?.tree ?? {} : {};
        const diffs = diffTrees(parentTree, commit.tree);
        for (const d of diffs) {
          lines.push({
            text: `     ${d.filePath} | +${d.additions} -${d.deletions}`,
            tone: 'muted',
          });
        }
      }
      lines.push({ text: '' });
    }
  }

  return { state, lines, exitCode: 0, action: 'log' };
}

/* ============================================================================
 * Pull Request / リモート操作（GitHub Web UI と Bot イベント用）
 * ============================================================================ */

/** PRの作成（origin上の headBranch -> baseBranch） */
export function createPullRequest(
  state: GitRepoState,
  params: {
    title: string;
    description: string;
    baseBranch: string;
    headBranch: string;
    author: string;
  },
): { ok: true; state: GitRepoState; pr: PullRequest } | { ok: false; error: string } {
  const { title, description, baseBranch, headBranch, author } = params;
  if (!title.trim()) {
    return { ok: false, error: 'PRのタイトルを入力してください。' };
  }
  if (baseBranch === headBranch) {
    return { ok: false, error: 'ベースブランチとマージ元ブランチには異なるブランチを選んでください。' };
  }

  const baseHash = state.remote.branches[baseBranch];
  const headHash = state.remote.branches[headBranch];
  if (!baseHash) {
    return { ok: false, error: `リモートにベースブランチ '${baseBranch}' が存在しません。` };
  }
  if (!headHash) {
    return {
      ok: false,
      error: `リモートにブランチ '${headBranch}' が見つかりません。先に "git push -u origin ${headBranch}" を実行してください。`,
    };
  }
  if (baseHash === headHash || isAncestor(state.remote.commits, headHash, baseHash)) {
    return {
      ok: false,
      error: `'${baseBranch}' と '${headBranch}' の間に新しいコミット差分がありません。`,
    };
  }

  const existing = state.remote.pullRequests.find(
    (p) => p.status === 'open' && p.baseBranch === baseBranch && p.headBranch === headBranch,
  );
  if (existing) {
    return { ok: false, error: `このブランチ間のオープンなPR（#${existing.number}）が既に存在します。` };
  }

  const next = cloneRepoState(state);
  const number = next.remote.nextPrNumber;
  next.remote.nextPrNumber += 1;

  const pr: PullRequest = {
    number,
    title: title.trim(),
    description: description.trim() || '変更内容の確認をお願いします。',
    baseBranch,
    headBranch,
    author,
    status: 'open',
    reviewState: 'pending',
    everRequestedChanges: false,
    createdAt: nextTimestamp(next),
    events: [],
  };

  next.remote.pullRequests.push(pr);
  return { ok: true, state: next, pr };
}

/** PRにレビューやコメントを追加する */
export function addPullRequestReview(
  state: GitRepoState,
  prNumber: number,
  params: {
    author: string;
    authorRole?: string;
    reviewState?: PullRequestReviewState;
    body: string;
  },
): { ok: true; state: GitRepoState; pr: PullRequest } | { ok: false; error: string } {
  const next = cloneRepoState(state);
  const pr = next.remote.pullRequests.find((p) => p.number === prNumber);
  if (!pr) {
    return { ok: false, error: `PR #${prNumber} が見つかりません。` };
  }

  let eventType: 'comment' | 'review_changes_requested' | 'review_approved' = 'comment';
  if (params.reviewState === 'changes_requested') {
    eventType = 'review_changes_requested';
    pr.reviewState = 'changes_requested';
    pr.everRequestedChanges = true;
  } else if (params.reviewState === 'approved') {
    eventType = 'review_approved';
    pr.reviewState = 'approved';
  }

  pr.events.push({
    id: `evt-${next.historyCounter}-${pr.events.length + 1}`,
    type: eventType,
    author: params.author,
    authorRole: params.authorRole,
    body: params.body,
    timestamp: nextTimestamp(next),
  });

  return { ok: true, state: next, pr };
}

/** PRがコンフリクトなくマージ可能か事前チェックする */
export function checkPullRequestMergeable(
  state: GitRepoState,
  prNumber: number,
): { mergeable: boolean; conflictedFiles: string[] } {
  const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
  if (!pr || pr.status !== 'open') {
    return { mergeable: false, conflictedFiles: [] };
  }
  const baseHash = state.remote.branches[pr.baseBranch];
  const headHash = state.remote.branches[pr.headBranch];
  if (!baseHash || !headHash) {
    return { mergeable: false, conflictedFiles: [] };
  }
  if (isAncestor(state.remote.commits, baseHash, headHash)) {
    return { mergeable: true, conflictedFiles: [] };
  }

  const mergeBaseHash = findMergeBase(state.remote.commits, baseHash, headHash);
  const baseTree = mergeBaseHash ? state.remote.commits[mergeBaseHash].tree : {};
  const oursTree = state.remote.commits[baseHash].tree;
  const theirsTree = state.remote.commits[headHash].tree;

  const allPaths = Array.from(
    new Set([...Object.keys(baseTree), ...Object.keys(oursTree), ...Object.keys(theirsTree)]),
  );
  const conflictedFiles: string[] = [];

  for (const path of allPaths) {
    const b = baseTree[path];
    const o = oursTree[path];
    const t = theirsTree[path];
    if (o === t || o === b || t === b) continue;
    const res = threeWayMergeText(b ?? '', o ?? '', t ?? '', pr.baseBranch, pr.headBranch);
    if (res.hasConflict) {
      conflictedFiles.push(path);
    }
  }

  return { mergeable: conflictedFiles.length === 0, conflictedFiles };
}

/** PRをリモート上でマージする（通常2親Mergeコミット / Squash and merge 対応） */
export function mergePullRequest(
  state: GitRepoState,
  prNumber: number,
  mergedBy: string,
  mergedByRole = '管理者',
  strategy: 'merge' | 'squash' = 'merge',
): { ok: true; state: GitRepoState; pr: PullRequest } | { ok: false; error: string } {
  const prCheck = checkPullRequestMergeable(state, prNumber);
  const existingPr = state.remote.pullRequests.find((p) => p.number === prNumber);
  if (!existingPr) {
    return { ok: false, error: `PR #${prNumber} が見つかりません。` };
  }
  if (existingPr.status !== 'open') {
    return { ok: false, error: `PR #${prNumber} はすでにクローズまたはマージ済みです。` };
  }
  if (!prCheck.mergeable) {
    return {
      ok: false,
      error: `コンフリクトが発生しているためマージできません（対象: ${prCheck.conflictedFiles.join(', ')}）。ローカルで "git pull origin ${existingPr.baseBranch}" を実行して解消・再Pushしてください。`,
    };
  }

  const next = cloneRepoState(state);
  const pr = next.remote.pullRequests.find((p) => p.number === prNumber)!;
  const baseHash = next.remote.branches[pr.baseBranch];
  const headHash = next.remote.branches[pr.headBranch];

  const mergeBaseHash = findMergeBase(next.remote.commits, baseHash, headHash);
  const baseTree = mergeBaseHash ? next.remote.commits[mergeBaseHash].tree : {};
  const oursTree = next.remote.commits[baseHash].tree;
  const theirsTree = next.remote.commits[headHash].tree;

  const allPaths = Array.from(
    new Set([...Object.keys(baseTree), ...Object.keys(oursTree), ...Object.keys(theirsTree)]),
  );
  const mergedTree: Record<string, string> = {};
  for (const path of allPaths) {
    const b = baseTree[path];
    const o = oursTree[path];
    const t = theirsTree[path];
    if (o === t || t === b) {
      if (o !== undefined) mergedTree[path] = o;
    } else if (o === b) {
      if (t !== undefined) mergedTree[path] = t;
    } else {
      const res = threeWayMergeText(b ?? '', o ?? '', t ?? '', pr.baseBranch, pr.headBranch);
      mergedTree[path] = res.merged;
    }
  }

  const isSquash = strategy === 'squash';
  const mergeMsg = isSquash
    ? `${pr.title} (#${pr.number})`
    : `Merge pull request #${pr.number} from ${pr.headBranch}`;
  const timestamp = nextTimestamp(next);
  const parents = isSquash ? [baseHash] : [baseHash, headHash];
  const mergeHash = generateCommitHash(parents, mergeMsg, mergedTree, next.historyCounter);

  const mergeCommit: GitCommit = {
    hash: mergeHash,
    parents,
    message: mergeMsg,
    author: mergedBy,
    timestamp,
    tree: { ...mergedTree },
  };

  next.remote.commits[mergeHash] = mergeCommit;
  next.remote.branches[pr.baseBranch] = mergeHash;

  // ローカルのオブジェクトストア＆リモート追跡参照も最新に同期してCommitsグラフへ即時反映する
  copyReachableCommits(next.remote.commits, next.commits, mergeHash);
  next.remoteTracking[pr.baseBranch] = mergeHash;

  pr.status = 'merged';
  pr.reviewState = 'approved';
  pr.mergeCommitHash = mergeHash;
  pr.mergeStrategy = strategy;
  pr.events.push({
    id: `evt-${next.historyCounter}-${pr.events.length + 1}`,
    type: 'merged',
    author: mergedBy,
    authorRole: mergedByRole,
    body: isSquash
      ? `Pull Request #${pr.number} を ${pr.baseBranch} へ Squash and merge しました（${shortHash(mergeHash)}）`
      : `Pull Request #${pr.number} を ${pr.baseBranch} へマージしました（${shortHash(mergeHash)}）`,
    timestamp,
    commitHash: mergeHash,
  });

  // PRタイトル・本文の Closes #N / Fixes #N / Resolves #N に基づき対象 Issue を自動クローズ
  const closingNumbers = extractClosingIssueNumbers(`${pr.title}\n${pr.description}`);
  for (const issueNum of closingNumbers) {
    const issue = next.remote.issues.find((i) => i.number === issueNum && i.status === 'open');
    if (issue) {
      issue.status = 'closed';
      issue.closedByPrNumber = pr.number;
      issue.events.push({
        id: `issue-evt-${next.historyCounter}-${issue.events.length + 1}`,
        type: 'closed_by_pr',
        author: mergedBy,
        authorRole: mergedByRole,
        body: `PR #${pr.number} のマージにより自動クローズされました`,
        timestamp,
        prNumber: pr.number,
      });
    }
  }

  return { ok: true, state: next, pr };
}

/** PRのUnified Diff（Files changed タブ用）をリモートDAGから直接計算する */
export function getPullRequestDiff(state: GitRepoState, prNumber: number): FileDiff[] {
  const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
  if (!pr) return [];

  if (pr.status === 'merged' && pr.mergeCommitHash) {
    const mergeCommit = state.remote.commits[pr.mergeCommitHash];
    if (mergeCommit && mergeCommit.parents.length >= 1) {
      const baseTree = state.remote.commits[mergeCommit.parents[0]]?.tree ?? {};
      return diffTrees(baseTree, mergeCommit.tree);
    }
  }

  const baseHash = state.remote.branches[pr.baseBranch];
  const headHash = state.remote.branches[pr.headBranch];
  if (!baseHash || !headHash) return [];

  const mergeBaseHash = findMergeBase(state.remote.commits, baseHash, headHash);
  const compareBaseTree = mergeBaseHash
    ? state.remote.commits[mergeBaseHash]?.tree ?? {}
    : state.remote.commits[baseHash]?.tree ?? {};
  const headTree = state.remote.commits[headHash]?.tree ?? {};

  return diffTrees(compareBaseTree, headTree);
}

/** PRに含まれるコミット一覧を取得する */
export function getPullRequestCommits(state: GitRepoState, prNumber: number): GitCommit[] {
  const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
  if (!pr) return [];

  const headHash =
    pr.status === 'merged' && pr.mergeCommitHash
      ? state.remote.commits[pr.mergeCommitHash]?.parents[1]
      : state.remote.branches[pr.headBranch];
  const baseHash =
    pr.status === 'merged' && pr.mergeCommitHash
      ? state.remote.commits[pr.mergeCommitHash]?.parents[0]
      : state.remote.branches[pr.baseBranch];

  if (!headHash || !baseHash) return [];

  const allFromHead = collectCommitsSorted(state.remote.commits, [headHash]);
  return allFromHead.filter((c) => !isAncestor(state.remote.commits, c.hash, baseHash));
}

/**
 * 任意コミットとその第1親とのファイル差分を取得する（Commitsタブ詳細展開用）。
 */
export function getCommitDiff(state: GitRepoState, commitHash: string): FileDiff[] {
  const commit = state.commits[commitHash] ?? state.remote.commits[commitHash];
  if (!commit) return [];
  const parentHash = commit.parents[0];
  const parentTree = parentHash
    ? (state.commits[parentHash] ?? state.remote.commits[parentHash])?.tree ?? {}
    : {};
  return diffTrees(parentTree, commit.tree);
}

/**
 * git stash（退避 / list / pop / apply / drop）実装。
 */
export function gitStash(state: GitRepoState, args: string[]): CommandExecutionResult {
  const sub = args[0] ?? 'push';

  if (sub === 'list') {
    if (state.stashes.length === 0) {
      return {
        state,
        lines: [{ text: '(退避中の stash はありません)', tone: 'muted' }],
        exitCode: 0,
        action: 'stash',
      };
    }
    return {
      state,
      lines: state.stashes.map((entry, idx) => ({
        text: `stash@{${idx}}: WIP on ${entry.branch}: ${shortHash(entry.headHash)} ${entry.message}`,
        tone: 'info' as const,
      })),
      exitCode: 0,
      action: 'stash',
    };
  }

  if (sub === 'drop') {
    if (state.stashes.length === 0) {
      return {
        state,
        lines: [{ text: 'error: No stash entries found.', tone: 'error' }],
        exitCode: 1,
        action: 'stash',
      };
    }
    const next = cloneRepoState(state);
    const dropped = next.stashes.shift()!;
    return {
      state: next,
      lines: [{ text: `Dropped stash@{0} (${shortHash(dropped.headHash)} ${dropped.message})`, tone: 'warning' }],
      exitCode: 0,
      action: 'stash',
    };
  }

  if (sub === 'pop' || sub === 'apply') {
    if (state.stashes.length === 0) {
      return {
        state,
        lines: [{ text: 'error: No stash entries found.', tone: 'error' }],
        exitCode: 1,
        action: 'stash',
      };
    }
    if (state.mergeState) {
      return {
        state,
        lines: [{ text: 'error: マージ処理中のため stash を復元できません。', tone: 'error' }],
        exitCode: 1,
        action: 'stash',
      };
    }
    const next = cloneRepoState(state);
    const entry = sub === 'pop' ? next.stashes.shift()! : next.stashes[0];
    const stashBaseTree = next.commits[entry.headHash]?.tree ?? {};

    // stash 時点の baseTree と退避時 workingDir の差分を現在の workingDir へ適用する
    const allPaths = Array.from(
      new Set([...Object.keys(stashBaseTree), ...Object.keys(entry.workingDir)]),
    );
    const restoredFiles: string[] = [];
    for (const p of allPaths) {
      if (entry.workingDir[p] !== stashBaseTree[p]) {
        if (entry.workingDir[p] === undefined) {
          delete next.workingDir[p];
        } else {
          next.workingDir[p] = entry.workingDir[p];
        }
        restoredFiles.push(p);
      }
    }

    const lines: TerminalLine[] = [
      {
        text: `退避していた変更を復元しました: ${restoredFiles.length > 0 ? restoredFiles.join(', ') : '(変更なし)'}`,
        tone: 'success',
      },
    ];
    if (sub === 'pop') {
      lines.push({ text: `Dropped refs/stash@{0} (${shortHash(entry.headHash)})`, tone: 'muted' });
    }
    return { state: next, lines, exitCode: 0, action: 'stash' };
  }

  // push / save / 引数なし: 現在の未コミット変更（未追跡ファイルも含む）を退避
  const st = getWorkingTreeStatus(state);
  if (st.isClean) {
    return {
      state,
      lines: [{ text: 'No local changes to save', tone: 'muted' }],
      exitCode: 0,
      action: 'stash',
    };
  }
  if (state.mergeState) {
    return {
      state,
      lines: [{ text: 'error: コンフリクト未解消のまま stash はできません。', tone: 'error' }],
      exitCode: 1,
      action: 'stash',
    };
  }

  const next = cloneRepoState(state);
  const headHash = getHeadCommitHash(next);
  const headCommit = next.commits[headHash];
  const branch = getCurrentBranch(next) ?? 'HEAD';
  const mIdx = args.findIndex((a) => a === '-m' || a === '--message');
  const customMsg = mIdx !== -1 && args[mIdx + 1] ? args[mIdx + 1] : headCommit.message;

  next.stashes.unshift({
    id: `stash-${nextTimestamp(next)}`,
    branch,
    message: customMsg,
    headHash,
    index: { ...next.index },
    workingDir: { ...next.workingDir },
    createdAt: Date.now(),
  });
  next.stashUsedCount += 1;

  // ワーキングツリーとインデックスをHEAD状態へ戻す
  next.index = { ...headCommit.tree };
  next.workingDir = { ...headCommit.tree };

  return {
    state: next,
    lines: [
      {
        text: `Saved working directory and index state WIP on ${branch}: ${shortHash(headHash)} ${customMsg}`,
        tone: 'success',
      },
      {
        text: 'ヒント: 元の変更を取り出すには "git stash pop" を実行してください。',
        tone: 'muted',
      },
    ],
    exitCode: 0,
    action: 'stash',
  };
}

/**
 * git tag（一覧・作成・削除）実装。
 */
export function gitTag(state: GitRepoState, args: string[]): CommandExecutionResult {
  const deleteIdx = args.findIndex((a) => a === '-d' || a === '--delete');
  if (deleteIdx !== -1) {
    const target = args[deleteIdx + 1];
    if (!target) {
      return {
        state,
        lines: [{ text: 'fatal: 削除するタグ名を指定してください（例: git tag -d v1.0.0）', tone: 'error' }],
        exitCode: 128,
        action: 'tag',
      };
    }
    if (!state.tags[target]) {
      return {
        state,
        lines: [{ text: `error: tag '${target}' not found.`, tone: 'error' }],
        exitCode: 1,
        action: 'tag',
      };
    }
    const next = cloneRepoState(state);
    const oldHash = shortHash(next.tags[target]);
    delete next.tags[target];
    return {
      state: next,
      lines: [{ text: `Deleted tag '${target}' (was ${oldHash})`, tone: 'success' }],
      exitCode: 0,
      action: 'tag',
      meta: { tag: target },
    };
  }

  // -a <name> -m "..." 形式にも対応
  const filteredArgs: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '-m' || args[i] === '--message') {
      i++;
      continue;
    }
    if (args[i] === '-a' || args[i] === '--annotate') {
      continue;
    }
    filteredArgs.push(args[i]);
  }

  if (filteredArgs.length === 0) {
    const tagNames = Object.keys(state.tags).sort();
    if (tagNames.length === 0) {
      return {
        state,
        lines: [{ text: '(タグはまだ作成されていません)', tone: 'muted' }],
        exitCode: 0,
        action: 'tag',
      };
    }
    return {
      state,
      lines: tagNames.map((t) => ({
        text: `${t}  (${shortHash(state.tags[t])})`,
        tone: 'info' as const,
      })),
      exitCode: 0,
      action: 'tag',
    };
  }

  const tagName = filteredArgs[0];
  if (!isValidBranchName(tagName)) {
    return {
      state,
      lines: [{ text: `fatal: '${tagName}' is not a valid tag name.`, tone: 'error' }],
      exitCode: 128,
      action: 'tag',
    };
  }
  if (state.tags[tagName]) {
    return {
      state,
      lines: [{ text: `fatal: tag '${tagName}' already exists`, tone: 'error' }],
      exitCode: 128,
      action: 'tag',
    };
  }

  const targetRef = filteredArgs[1];
  const targetHash = targetRef ? resolveRef(state, targetRef) : getHeadCommitHash(state);
  if (!targetHash) {
    return {
      state,
      lines: [{ text: `fatal: '${targetRef}' is not a valid commit reference.`, tone: 'error' }],
      exitCode: 128,
      action: 'tag',
    };
  }

  const next = cloneRepoState(state);
  next.tags[tagName] = targetHash;
  return {
    state: next,
    lines: [
      { text: `タグ '${tagName}' をコミット ${shortHash(targetHash)} に作成しました。`, tone: 'success' },
      { text: `ヒント: リモートへ送信するには "git push origin ${tagName}" または "git push --tags" を実行します。`, tone: 'muted' },
    ],
    exitCode: 0,
    action: 'tag',
    meta: { tag: tagName, commitHash: targetHash },
  };
}

/**
 * git cherry-pick <commit> 実装（指定コミットの差分を現在のブランチへ新しいコミットとして適用）。
 */
export function gitCherryPick(
  state: GitRepoState,
  targetRef: string,
  author = 'you',
): CommandExecutionResult {
  if (!targetRef) {
    return {
      state,
      lines: [{ text: 'fatal: cherry-pick するコミットハッシュを指定してください。', tone: 'error' }],
      exitCode: 128,
      action: 'cherry-pick',
    };
  }
  const st = getWorkingTreeStatus(state);
  if (!st.isClean) {
    return {
      state,
      lines: [{ text: 'error: 未コミットの変更があるため cherry-pick できません。', tone: 'error' }],
      exitCode: 1,
      action: 'cherry-pick',
    };
  }
  const targetHash = resolveRef(state, targetRef);
  const targetCommit = targetHash ? state.commits[targetHash] : undefined;
  if (!targetHash || !targetCommit) {
    return {
      state,
      lines: [{ text: `fatal: bad revision '${targetRef}'`, tone: 'error' }],
      exitCode: 128,
      action: 'cherry-pick',
    };
  }

  const next = cloneRepoState(state);
  const parentHash = targetCommit.parents[0];
  const baseTree = parentHash ? next.commits[parentHash]?.tree ?? {} : {};
  const headHash = getHeadCommitHash(next);
  const oursTree = next.commits[headHash].tree;
  const theirsTree = targetCommit.tree;

  const allPaths = Array.from(
    new Set([...Object.keys(baseTree), ...Object.keys(oursTree), ...Object.keys(theirsTree)]),
  ).sort();
  const mergedTree: Record<string, string> = {};
  const conflictedFiles: string[] = [];

  for (const p of allPaths) {
    const b = baseTree[p];
    const o = oursTree[p];
    const t = theirsTree[p];
    if (o === t || t === b) {
      if (o !== undefined) mergedTree[p] = o;
    } else if (o === b) {
      if (t !== undefined) mergedTree[p] = t;
    } else {
      const m = threeWayMergeText(b ?? '', o ?? '', t ?? '', 'HEAD', shortHash(targetHash));
      mergedTree[p] = m.merged;
      if (m.hasConflict) conflictedFiles.push(p);
    }
  }

  if (conflictedFiles.length > 0) {
    next.workingDir = mergedTree;
    const nextIndex = { ...mergedTree };
    for (const cf of conflictedFiles) {
      if (oursTree[cf] !== undefined) nextIndex[cf] = oursTree[cf];
    }
    next.index = nextIndex;
    next.mergeState = {
      targetRef: shortHash(targetHash),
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
        { text: 'cherry-pick でコンフリクトが発生しました。エディタで解消・保存後、git add → git commit してください。', tone: 'warning' },
      ],
      exitCode: 1,
      action: 'cherry-pick',
      meta: { hadConflict: true },
    };
  }

  const timestamp = nextTimestamp(next);
  const newHash = generateCommitHash([headHash], targetCommit.message, mergedTree, next.historyCounter);
  next.commits[newHash] = {
    hash: newHash,
    parents: [headHash],
    message: targetCommit.message,
    author,
    timestamp,
    tree: { ...mergedTree },
  };
  if (next.head.type === 'branch') {
    next.branches[next.head.branch] = newHash;
  } else {
    next.head = { type: 'detached', hash: newHash };
  }
  next.index = { ...mergedTree };
  next.workingDir = { ...mergedTree };
  recordReflog(next, newHash, 'cherry-pick', targetCommit.message, timestamp);

  const branchLabel = getCurrentBranch(next) ?? 'HEAD';
  return {
    state: next,
    lines: [{ text: `[${branchLabel} ${shortHash(newHash)}] ${targetCommit.message}`, tone: 'success' }],
    exitCode: 0,
    action: 'cherry-pick',
    meta: { branch: branchLabel, commitHash: newHash },
  };
}

/** PRをクローズ（却下・取り下げ）する */
export function closePullRequest(
  state: GitRepoState,
  prNumber: number,
  closedBy: string,
  closedByRole = '管理者',
  reason?: string,
): { ok: true; state: GitRepoState; pr: PullRequest } | { ok: false; error: string } {
  const existing = state.remote.pullRequests.find((p) => p.number === prNumber);
  if (!existing) {
    return { ok: false, error: `PR #${prNumber} が見つかりません。` };
  }
  if (existing.status !== 'open') {
    return { ok: false, error: `PR #${prNumber} は現在 Open 状態ではありません。` };
  }
  const next = cloneRepoState(state);
  const pr = next.remote.pullRequests.find((p) => p.number === prNumber)!;
  pr.status = 'closed';
  pr.events.push({
    id: `evt-${next.historyCounter}-${pr.events.length + 1}`,
    type: 'closed',
    author: closedBy,
    authorRole: closedByRole,
    body: reason?.trim() || `Pull Request #${pr.number} をクローズしました。`,
    timestamp: nextTimestamp(next),
  });
  return { ok: true, state: next, pr };
}

/** クローズされたPRを再オープンする */
export function reopenPullRequest(
  state: GitRepoState,
  prNumber: number,
  reopenedBy: string,
  reopenedByRole = '管理者',
): { ok: true; state: GitRepoState; pr: PullRequest } | { ok: false; error: string } {
  const existing = state.remote.pullRequests.find((p) => p.number === prNumber);
  if (!existing) {
    return { ok: false, error: `PR #${prNumber} が見つかりません。` };
  }
  if (existing.status !== 'closed') {
    return { ok: false, error: `PR #${prNumber} は Closed 状態ではないため再オープンできません。` };
  }
  const next = cloneRepoState(state);
  const pr = next.remote.pullRequests.find((p) => p.number === prNumber)!;
  pr.status = 'open';
  pr.events.push({
    id: `evt-${next.historyCounter}-${pr.events.length + 1}`,
    type: 'reopened',
    author: reopenedBy,
    authorRole: reopenedByRole,
    body: `Pull Request #${pr.number} を再オープンしました。`,
    timestamp: nextTimestamp(next),
  });
  return { ok: true, state: next, pr };
}

/**
 * Bot（別開発者やチームメンバー）がリモートブランチへ直接コミット＆Pushするヘルパー。
 * Stage 4の修正コミットPush・Stage 5の他メンバー先行更新を本物のGit DAG操作として再現する。
 */
export function commitDirectlyToRemote(
  state: GitRepoState,
  params: {
    branch: string;
    patchFiles: Record<string, string>;
    deleteFiles?: string[];
    message: string;
    author: string;
    authorRole?: string;
    /** 既存ブランチの代わりにベースブランチから新規作成する場合 */
    fromBranch?: string;
    /** 該当ブランチにOpenなPRがあればタイムラインへ追加するコメント */
    prFollowUpComment?: string;
  },
): { state: GitRepoState; commitHash: string } {
  const next = cloneRepoState(state);
  const parentHash =
    next.remote.branches[params.branch] ??
    (params.fromBranch ? next.remote.branches[params.fromBranch] : undefined) ??
    next.remote.branches[next.defaultBranch];

  const parentTree = parentHash ? next.remote.commits[parentHash]?.tree ?? {} : {};
  const nextTree = { ...parentTree, ...params.patchFiles };
  if (params.deleteFiles) {
    for (const delPath of params.deleteFiles) {
      delete nextTree[delPath];
    }
  }
  const timestamp = nextTimestamp(next);
  const parents = parentHash ? [parentHash] : [];
  const newHash = generateCommitHash(parents, params.message, nextTree, next.historyCounter);

  next.remote.commits[newHash] = {
    hash: newHash,
    parents,
    message: params.message,
    author: params.author,
    timestamp,
    tree: nextTree,
  };
  next.remote.branches[params.branch] = newHash;

  const openPr = next.remote.pullRequests.find(
    (p) => p.status === 'open' && p.headBranch === params.branch,
  );
  if (openPr) {
    openPr.events.push({
      id: `evt-${next.historyCounter}-${openPr.events.length + 1}`,
      type: 'commit_pushed',
      author: params.author,
      authorRole: params.authorRole ?? '開発者Bot',
      body: `修正コミットを Push しました: ${params.message}`,
      timestamp,
      commitHash: newHash,
    });
    if (params.prFollowUpComment) {
      openPr.events.push({
        id: `evt-${next.historyCounter}-${openPr.events.length + 2}`,
        type: 'comment',
        author: params.author,
        authorRole: params.authorRole ?? '開発者Bot',
        body: params.prFollowUpComment,
        timestamp: nextTimestamp(next),
      });
    }
    if (openPr.reviewState === 'changes_requested') {
      openPr.reviewState = 'pending';
    }
  }

  return { state: next, commitHash: newHash };
}

/** 2つのテキスト間の単一ファイルDiffを計算する再エクスポート */
export { computeFileDiff };
