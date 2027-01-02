import { getCurrentBranch, getHeadCommitHash, isAncestor, shortHash } from './dag.ts';
import { splitLines } from './diff.ts';
import {
  cloneRepoState,
  getWorkingTreeStatus,
  nextTimestamp,
  recordReflog,
  resolveRef,
} from './engine.ts';
import { isPathIgnored } from './ignore.ts';
import type {
  CommandExecutionResult,
  GitCommit,
  GitRepoState,
  TerminalLine,
} from './types.ts';

/**
 * badHash から到達可能かつ goodHashes の祖先ではない候補コミット群を
 * 古い順（→ badHash が末尾）で収集する。
 */
function computeBisectCandidates(
  commits: Record<string, GitCommit>,
  badHash: string,
  goodHashes: string[],
): string[] {
  const reachableFromBad = new Set<string>();
  const stack = [badHash];
  while (stack.length > 0) {
    const cur = stack.pop()!;
    if (reachableFromBad.has(cur)) continue;
    const c = commits[cur];
    if (!c) continue;
    reachableFromBad.add(cur);
    for (const p of c.parents) {
      stack.push(p);
    }
  }

  const excluded = new Set<string>();
  for (const g of goodHashes) {
    const gStack = [g];
    while (gStack.length > 0) {
      const cur = gStack.pop()!;
      if (excluded.has(cur)) continue;
      const c = commits[cur];
      if (!c) continue;
      excluded.add(cur);
      for (const p of c.parents) {
        gStack.push(p);
      }
    }
  }

  const candidates = Array.from(reachableFromBad).filter((h) => !excluded.has(h));
  // 祖先を先（古い順）に並べる（badHash を必ず末尾へ）
  candidates.sort((a, b) => {
    if (a === badHash) return 1;
    if (b === badHash) return -1;
    if (isAncestor(commits, a, b)) return -1;
    if (isAncestor(commits, b, a)) return 1;
    return (commits[a]?.timestamp ?? 0) - (commits[b]?.timestamp ?? 0);
  });

  return candidates;
}

/**
 * bisect の次ステップを計算し、必要であれば中間コミットへデタッチドHEADチェックアウトする。
 */
function advanceBisectStep(next: GitRepoState): {
  lines: TerminalLine[];
  foundHash?: string;
} {
  const bs = next.bisectState!;
  if (!bs.badHash || bs.goodHashes.length === 0) {
    const need = !bs.badHash ? 'bad' : 'good';
    return {
      lines: [
        {
          text: `status: waiting for both good and bad commits（次は "git bisect ${need} [<コミット>]" を指定してください）`,
          tone: 'info',
        },
      ],
    };
  }

  const candidates = computeBisectCandidates(next.commits, bs.badHash, bs.goodHashes);
  bs.candidates = candidates;

  if (candidates.length === 0) {
    return {
      lines: [
        {
          text: 'error: good と bad の範囲に矛盾があります。"git bisect reset" でやり直してください。',
          tone: 'error',
        },
      ],
    };
  }

  // 候補が1件（badHash のみ）に絞り込まれたら原因コミット確定！
  if (candidates.length === 1) {
    const culpritHash = candidates[0];
    const culprit = next.commits[culpritHash];
    bs.foundBadHash = culpritHash;
    if (!next.bisectFoundHashes.includes(culpritHash)) {
      next.bisectFoundHashes.push(culpritHash);
    }
    if (culprit) {
      next.head = { type: 'detached', hash: culpritHash };
      next.index = { ...culprit.tree };
      next.workingDir = { ...culprit.tree };
    }
    return {
      foundHash: culpritHash,
      lines: [
        { text: `${culpritHash} is the first bad commit`, tone: 'success' },
        { text: `commit ${culpritHash}`, tone: 'warning' },
        { text: `Author: ${culprit?.author ?? 'unknown'}`, tone: 'muted' },
        { text: `    ${culprit?.message ?? ''}`, tone: 'default' },
        {
          text: '🎯 バグ混入コミットを特定しました！"git bisect reset" で元のブランチへ戻りましょう。',
          tone: 'info',
        },
      ],
    };
  }

  // 二分探索の中央コミットを選択（badHash 自身はテスト済みなので除外）
  const testable = candidates.slice(0, candidates.length - 1);
  const midIdx = Math.floor(testable.length / 2);
  const midHash = testable[midIdx];
  const midCommit = next.commits[midHash];

  next.head = { type: 'detached', hash: midHash };
  next.index = { ...midCommit.tree };
  next.workingDir = { ...midCommit.tree };
  recordReflog(
    next,
    midHash,
    'bisect',
    `checking out ${shortHash(midHash)} (${midCommit.message})`,
    nextTimestamp(next),
  );

  const steps = Math.max(1, Math.ceil(Math.log2(candidates.length)));
  return {
    lines: [
      {
        text: `Bisecting: ${testable.length} revision(s) left to test after this (roughly ${steps} step(s))`,
        tone: 'info',
      },
      {
        text: `[${shortHash(midHash)}] ${midCommit.message}`,
        tone: 'warning',
      },
      {
        text: 'ファイルを確認して問題があれば "git bisect bad"、正常なら "git bisect good" を実行してください。',
        tone: 'muted',
      },
    ],
  };
}

/**
 * git bisect [start | bad | good | status | reset] 実装。
 * コミット履歴を二分探索し、バグ混入コミットを O(log N) ステップで特定する。
 */
export function gitBisect(state: GitRepoState, args: string[]): CommandExecutionResult {
  const sub = args[0];

  if (!sub || sub === 'help') {
    return {
      state,
      lines: [
        { text: 'usage: git bisect <start | bad [<ref>] | good [<ref>] | status | reset>', tone: 'info' },
        { text: '  例: git bisect start → git bisect bad → git bisect good <正常コミット>', tone: 'muted' },
      ],
      exitCode: 0,
      action: 'bisect',
    };
  }

  if (sub === 'start') {
    const st = getWorkingTreeStatus(state);
    if (!st.isClean) {
      return {
        state,
        lines: [
          {
            text: 'error: 未コミットの変更があるため git bisect を開始できません。先に commit または stash してください。',
            tone: 'error',
          },
        ],
        exitCode: 1,
        action: 'bisect',
      };
    }

    const next = cloneRepoState(state);
    const originalBranch = getCurrentBranch(next);
    const originalHeadHash = getHeadCommitHash(next);
    next.bisectState = {
      originalBranch,
      originalHeadHash,
      badHash: null,
      goodHashes: [],
      candidates: [],
    };

    const lines: TerminalLine[] = [
      { text: 'git bisect（二分探索）を開始しました。', tone: 'info' },
    ];

    // 省略記法: git bisect start <bad> <good>
    const badArg = args[1];
    const goodArg = args[2];
    if (badArg) {
      const bHash = resolveRef(next, badArg);
      if (!bHash) {
        return {
          state,
          lines: [{ text: `fatal: Bad rev input: ${badArg}`, tone: 'error' }],
          exitCode: 128,
          action: 'bisect',
        };
      }
      next.bisectState.badHash = bHash;
    }
    if (goodArg) {
      const gHash = resolveRef(next, goodArg);
      if (!gHash) {
        return {
          state,
          lines: [{ text: `fatal: Bad rev input: ${goodArg}`, tone: 'error' }],
          exitCode: 128,
          action: 'bisect',
        };
      }
      next.bisectState.goodHashes.push(gHash);
    }

    const step = advanceBisectStep(next);
    return {
      state: next,
      lines: [...lines, ...step.lines],
      exitCode: 0,
      action: 'bisect',
      meta: step.foundHash ? { bisectFoundHash: step.foundHash } : undefined,
    };
  }

  if (sub === 'reset') {
    if (!state.bisectState) {
      return {
        state,
        lines: [{ text: 'We are not bisecting.', tone: 'muted' }],
        exitCode: 0,
        action: 'bisect',
      };
    }
    const next = cloneRepoState(state);
    const { originalBranch, originalHeadHash } = next.bisectState!;
    const targetHash =
      (originalBranch && next.branches[originalBranch]) || originalHeadHash;
    const targetCommit = next.commits[targetHash];

    if (originalBranch && next.branches[originalBranch]) {
      next.head = { type: 'branch', branch: originalBranch };
    } else {
      next.head = { type: 'detached', hash: targetHash };
    }
    if (targetCommit) {
      next.index = { ...targetCommit.tree };
      next.workingDir = { ...targetCommit.tree };
    }
    next.bisectState = null;
    recordReflog(
      next,
      targetHash,
      'checkout',
      `bisect reset to ${originalBranch ?? shortHash(targetHash)}`,
      nextTimestamp(next),
    );

    return {
      state: next,
      lines: [
        {
          text: `Previous HEAD position restored. Switched back to ${originalBranch ? `branch '${originalBranch}'` : shortHash(targetHash)}.`,
          tone: 'success',
        },
      ],
      exitCode: 0,
      action: 'bisect',
    };
  }

  if (sub === 'status' || sub === 'log') {
    if (!state.bisectState) {
      return {
        state,
        lines: [{ text: '現在 git bisect は実行中ではありません。', tone: 'muted' }],
        exitCode: 0,
        action: 'bisect',
      };
    }
    const bs = state.bisectState;
    return {
      state,
      lines: [
        { text: `Bisect 進行中（元のブランチ: ${bs.originalBranch ?? 'detached'}）`, tone: 'info' },
        { text: `  bad : ${bs.badHash ? shortHash(bs.badHash) : '(未指定)'}`, tone: 'error' },
        {
          text: `  good: ${bs.goodHashes.length > 0 ? bs.goodHashes.map(shortHash).join(', ') : '(未指定)'}`,
          tone: 'success',
        },
        { text: `  残り候補コミット数: ${bs.candidates.length} 件`, tone: 'default' },
      ],
      exitCode: 0,
      action: 'bisect',
    };
  }

  if (sub === 'bad' || sub === 'good') {
    if (!state.bisectState) {
      return {
        state,
        lines: [
          {
            text: 'error: 先に "git bisect start" で二分探索を開始してください。',
            tone: 'error',
          },
        ],
        exitCode: 1,
        action: 'bisect',
      };
    }

    const refArg = args[1] ?? 'HEAD';
    const targetHash = resolveRef(state, refArg);
    if (!targetHash || !state.commits[targetHash]) {
      return {
        state,
        lines: [{ text: `fatal: Bad rev input: ${refArg}`, tone: 'error' }],
        exitCode: 128,
        action: 'bisect',
      };
    }

    const next = cloneRepoState(state);
    const bs = next.bisectState!;
    if (sub === 'bad') {
      bs.badHash = targetHash;
    } else if (!bs.goodHashes.includes(targetHash)) {
      bs.goodHashes.push(targetHash);
    }

    const step = advanceBisectStep(next);
    return {
      state: next,
      lines: step.lines,
      exitCode: 0,
      action: 'bisect',
      meta: step.foundHash ? { bisectFoundHash: step.foundHash } : undefined,
    };
  }

  return {
    state,
    lines: [{ text: `git bisect: unknown subcommand '${sub}'`, tone: 'error' }],
    exitCode: 1,
    action: 'bisect',
  };
}

/**
 * git clean [-n | --dry-run] [-f | --force] [-d] [-x] 実装。
 * 未追跡の一時ファイル・生成物を安全にプレビューまたは削除する。
 */
export function gitClean(state: GitRepoState, args: string[]): CommandExecutionResult {
  const dryRun = args.includes('-n') || args.includes('--dry-run') || args.some((a) => /^-[a-z]*n[a-z]*$/.test(a));
  const force = args.includes('-f') || args.includes('--force') || args.some((a) => /^-[a-z]*f[a-z]*$/.test(a));
  const includeIgnored = args.includes('-x') || args.some((a) => /^-[a-z]*x[a-z]*$/.test(a));

  if (!dryRun && !force) {
    return {
      state,
      lines: [
        {
          text: 'fatal: clean.requireForce defaults to true and neither -n nor -f given; refusing to clean',
          tone: 'error',
        },
        {
          text: 'ヒント: 先に "git clean -n" で削除対象を確認し、問題なければ "git clean -f" で実行してください。',
          tone: 'muted',
        },
      ],
      exitCode: 128,
      action: 'clean',
    };
  }

  const gitignore = state.workingDir['.gitignore'];
  const targets = Object.keys(state.workingDir)
    .filter((filePath) => {
      if (state.index[filePath] !== undefined) return false;
      if (!includeIgnored && isPathIgnored(filePath, gitignore)) return false;
      return true;
    })
    .sort();

  if (targets.length === 0) {
    return {
      state,
      lines: [{ text: '削除対象の未追跡ファイルはありません。', tone: 'muted' }],
      exitCode: 0,
      action: 'clean',
    };
  }

  if (dryRun) {
    return {
      state,
      lines: targets.map((f) => ({ text: `Would remove ${f}`, tone: 'warning' as const })),
      exitCode: 0,
      action: 'clean',
    };
  }

  const next = cloneRepoState(state);
  for (const f of targets) {
    delete next.workingDir[f];
    if (!next.cleanedFiles.includes(f)) {
      next.cleanedFiles.push(f);
    }
  }

  return {
    state: next,
    lines: targets.map((f) => ({ text: `Removing ${f}`, tone: 'success' as const })),
    exitCode: 0,
    action: 'clean',
  };
}

/**
 * git grep [-i] [-n] <pattern> [file] 実装。
 * リポジトリ内の追跡済みファイルからキーワードを横断検索する。
 */
export function gitGrep(state: GitRepoState, args: string[]): CommandExecutionResult {
  const ignoreCase = args.includes('-i') || args.includes('--ignore-case');
  const positional = args.filter((a) => !a.startsWith('-'));
  const pattern = positional[0];
  const pathFilter = positional[1];

  if (!pattern) {
    return {
      state,
      lines: [{ text: 'usage: git grep [-i] <検索文字列> [ファイル名]', tone: 'warning' }],
      exitCode: 1,
      action: 'grep',
    };
  }

  const needle = ignoreCase ? pattern.toLowerCase() : pattern;
  const trackedPaths = Object.keys(state.index)
    .filter((p) => !pathFilter || p === pathFilter || p.includes(pathFilter))
    .sort();

  const lines: TerminalLine[] = [];
  for (const filePath of trackedPaths) {
    const content = state.workingDir[filePath] ?? state.index[filePath] ?? '';
    const fileLines = splitLines(content);
    fileLines.forEach((lineText, idx) => {
      const hay = ignoreCase ? lineText.toLowerCase() : lineText;
      if (hay.includes(needle)) {
        lines.push({
          text: `${filePath}:${idx + 1}:${lineText}`,
          tone: 'info',
        });
      }
    });
  }

  if (lines.length === 0) {
    return {
      state,
      lines: [{ text: `一致する行は見つかりませんでした: "${pattern}"`, tone: 'muted' }],
      exitCode: 1,
      action: 'grep',
    };
  }

  return {
    state,
    lines,
    exitCode: 0,
    action: 'grep',
  };
}
