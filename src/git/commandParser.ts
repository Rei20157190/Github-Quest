import {
  gitBlame,
  gitMergeAbort,
  gitMv,
  gitPullRebase,
  gitRebase,
  gitReflog,
  gitReset,
  gitRevert,
  gitRm,
  gitShow,
} from './advancedOps.ts';
import { gitBisect, gitClean, gitGrep } from './bisectOps.ts';
import {
  deleteWorkingFile,
  gitAdd,
  gitBranch,
  gitCherryPick,
  gitCommit,
  gitDiff,
  gitFetch,
  gitLog,
  gitMerge,
  gitPull,
  gitPush,
  gitRestore,
  gitStash,
  gitStatus,
  gitSwitch,
  gitTag,
} from './engine.ts';
import type { CommandExecutionResult, GitRepoState, TerminalLine } from './types.ts';

/**
 * シェルライクな引数トークナイザー（シングルクォート・ダブルクォート・エスケープ対応）。
 */
export function tokenizeCommand(input: string): string[] {
  const tokens: string[] = [];
  let current = '';
  let quote: '"' | "'" | null = null;
  let escaping = false;

  for (let i = 0; i < input.length; i++) {
    const ch = input[i];

    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }

    if (ch === '\\' && quote !== "'") {
      escaping = true;
      continue;
    }

    if (quote) {
      if (ch === quote) {
        quote = null;
      } else {
        current += ch;
      }
      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      continue;
    }

    if (/\s/.test(ch)) {
      if (current.length > 0) {
        tokens.push(current);
        current = '';
      }
      continue;
    }

    current += ch;
  }

  if (current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

/** ヘルプメッセージ行を生成 */
function buildHelpLines(): TerminalLine[] {
  return [
    { text: 'GitRole Quest 疑似ターミナル — 利用可能なコマンド:', tone: 'info' },
    { text: '  git status                       作業ツリーとステージ状態を確認', tone: 'default' },
    { text: '  git add <ファイル | .>           変更をステージングエリアへ追加', tone: 'default' },
    { text: '  git commit [-a] [--amend] [--no-edit] -m ".." コミット作成・直前修正', tone: 'default' },
    { text: '  git diff [--staged|--stat|A B]   変更差分・統計を表示', tone: 'default' },
    { text: '  git branch [-a|-m <新名>|-d/-D]  ブランチ一覧・作成・改名・削除', tone: 'default' },
    { text: '  git switch [-c|--detach|-] <名> [<SHA>] ブランチ切替・作成・SHA復活', tone: 'default' },
    { text: '  git merge [--squash|--no-ff|--abort] <名> マージ・Squash統合・中止', tone: 'default' },
    { text: '  git rebase <ブランチ>            履歴を一直線に付け替え', tone: 'default' },
    { text: '  git fetch / pull [--rebase]      リモート取得・マージ/リベース同期', tone: 'default' },
    { text: '  git push [-u|--force-with-lease|--delete|--tags] リモート送信・削除', tone: 'default' },
    { text: '  git stash [list | pop | drop]    作業中の変更を一時退避・復元', tone: 'default' },
    { text: '  git tag [<名前> | -d <名前>]     リリースタグの作成・一覧・削除', tone: 'default' },
    { text: '  git restore [--staged] [--source=<ref>] <file> 変更取消・過去版復元', tone: 'default' },
    { text: '  git reset [--soft|--mixed|--hard] <ref> コミット位置を巻き戻す', tone: 'default' },
    { text: '  git revert <ref>                 履歴を壊さず打ち消しコミットを作成', tone: 'default' },
    { text: '  git cherry-pick <ref>            特定の1コミットだけを移植', tone: 'default' },
    { text: '  git bisect <start|bad|good|reset> 二分探索でバグ混入コミットを特定', tone: 'default' },
    { text: '  git clean -n / -f                未追跡の一時ファイルをプレビュー/削除', tone: 'default' },
    { text: '  git grep [-i] <文字列>           追跡済みファイルから横断検索', tone: 'default' },
    { text: '  git reflog / show / blame        HEAD履歴・詳細差分・行別作成者調査', tone: 'default' },
    { text: '  git mv <元> <先> / git rm <file> ファイル名変更・削除をステージ', tone: 'default' },
    { text: '  git log [--oneline|--graph|--all|--stat|--grep=..|--author=..]', tone: 'default' },
    { text: '  ls / cat <ファイル> / rm <ファイル> / clear ファイル確認・削除・クリア', tone: 'muted' },
  ];
}

/**
 * ターミナル入力文字列をパースし、インメモリGitエンジンに対してコマンドを実行する。
 */
export function executeCommand(
  state: GitRepoState,
  rawInput: string,
  author = 'you',
): CommandExecutionResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { state, lines: [], exitCode: 0, action: 'other' };
  }

  const tokens = tokenizeCommand(trimmed);
  const cmd = tokens[0];
  const args = tokens.slice(1);

  if (cmd === 'clear') {
    return { state, lines: [], exitCode: 0, clearTerminal: true, action: 'other' };
  }

  if (cmd === 'help') {
    return { state, lines: buildHelpLines(), exitCode: 0, action: 'other' };
  }

  if (cmd === 'pwd') {
    return {
      state,
      lines: [{ text: `/workspace/${state.repoName}`, tone: 'default' }],
      exitCode: 0,
      action: 'other',
    };
  }

  if (cmd === 'ls') {
    const showAll = args.includes('-a') || args.includes('-la') || args.includes('-al');
    const files = Object.keys(state.workingDir)
      .filter((f) => showAll || !f.startsWith('.'))
      .sort();
    return {
      state,
      lines:
        files.length > 0
          ? [{ text: files.join('  '), tone: 'default' }]
          : [{ text: '(ファイルはありません)', tone: 'muted' }],
      exitCode: 0,
      action: 'other',
    };
  }

  if (cmd === 'cat') {
    const target = args[0];
    if (!target) {
      return {
        state,
        lines: [{ text: 'usage: cat <ファイル名>', tone: 'warning' }],
        exitCode: 1,
        action: 'other',
      };
    }
    const content = state.workingDir[target];
    if (content === undefined) {
      return {
        state,
        lines: [{ text: `cat: ${target}: No such file or directory`, tone: 'error' }],
        exitCode: 1,
        action: 'other',
      };
    }
    const contentLines = content.replace(/\r\n/g, '\n').split('\n');
    return {
      state,
      lines: contentLines.map((text) => ({ text, tone: 'default' as const })),
      exitCode: 0,
      action: 'other',
    };
  }

  if (cmd === 'rm') {
    const target = args.find((a) => !a.startsWith('-'));
    if (!target) {
      return {
        state,
        lines: [{ text: 'usage: rm <ファイル名>', tone: 'warning' }],
        exitCode: 1,
        action: 'other',
      };
    }
    if (state.workingDir[target] === undefined) {
      return {
        state,
        lines: [{ text: `rm: cannot remove '${target}': No such file or directory`, tone: 'error' }],
        exitCode: 1,
        action: 'other',
      };
    }
    return {
      state: deleteWorkingFile(state, target),
      lines: [{ text: `ファイルを削除しました: ${target}（復元: git restore ${target}）`, tone: 'muted' }],
      exitCode: 0,
      action: 'other',
    };
  }

  if (cmd !== 'git') {
    return {
      state,
      lines: [
        { text: `bash: ${cmd}: command not found`, tone: 'error' },
        { text: 'ヒント: "git status" や "help" を実行してみてください。', tone: 'muted' },
      ],
      exitCode: 127,
      action: 'other',
    };
  }

  const sub = args[0];
  const subArgs = args.slice(1);

  if (!sub || sub === 'help' || sub === '--help' || sub === '-h') {
    return { state, lines: buildHelpLines(), exitCode: 0, action: 'other' };
  }

  switch (sub) {
    case 'status':
      return gitStatus(state);

    case 'add':
      return gitAdd(state, subArgs);

    case 'commit': {
      const amend = subArgs.includes('--amend');
      const noEdit = subArgs.includes('--no-edit');
      const all =
        subArgs.includes('-a') ||
        subArgs.includes('--all') ||
        subArgs.some((a) => a === '-am' || a === '-ma');
      const mIndex = subArgs.findIndex(
        (a) => a === '-m' || a === '--message' || a === '-am' || a === '-ma',
      );
      let message = '';
      if (mIndex !== -1 && subArgs[mIndex + 1] !== undefined) {
        message = subArgs[mIndex + 1];
      } else {
        const inlineM = subArgs.find(
          (a) => (a.startsWith('-m') && a.length > 2) || (a.startsWith('-am') && a.length > 3),
        );
        if (inlineM) {
          message = inlineM.startsWith('-am') ? inlineM.slice(3) : inlineM.slice(2);
        }
      }
      if (!message && !amend) {
        return {
          state,
          lines: [
            { text: 'error: コミットメッセージを指定してください。', tone: 'error' },
            { text: '例: git commit -m "feat: トップページを更新"', tone: 'muted' },
          ],
          exitCode: 1,
          action: 'commit',
        };
      }
      return gitCommit(state, noEdit ? '' : message, author, { amend, all });
    }

    case 'branch':
      return gitBranch(state, subArgs);

    case 'switch': {
      const createFlag = subArgs.includes('-c') || subArgs.includes('--create');
      const detachFlag = subArgs.includes('--detach') || subArgs.includes('-d');
      const positional = subArgs.filter((a) => a === '-' || !a.startsWith('-'));
      const target = positional[0] ?? '';
      const startPoint = createFlag ? positional[1] : undefined;
      return gitSwitch(state, target, createFlag, { detach: detachFlag, startPoint });
    }

    case 'checkout': {
      const dashDashIdx = subArgs.indexOf('--');
      if (dashDashIdx !== -1) {
        const beforeDash = subArgs.slice(0, dashDashIdx).filter((a) => !a.startsWith('-'));
        const afterDash = subArgs.slice(dashDashIdx + 1);
        const sourceRef = beforeDash[0];
        return gitRestore(state, afterDash, false, sourceRef);
      }
      const createFlag = subArgs.includes('-b');
      const positional = subArgs.filter((a) => a === '-' || !a.startsWith('-'));
      const target = positional[0] ?? '';
      const startPoint = createFlag ? positional[1] : undefined;
      const isExistingBranchOrTracking =
        target === '-' ||
        Boolean(state.branches[target]) ||
        Boolean(state.remoteTracking[target]);
      return gitSwitch(state, target, createFlag, {
        detach: !createFlag && Boolean(target) && !isExistingBranchOrTracking,
        startPoint,
      });
    }

    case 'merge': {
      if (subArgs.includes('--abort')) {
        return gitMergeAbort(state);
      }
      const squash = subArgs.includes('--squash');
      const noFf = subArgs.includes('--no-ff');
      const target = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitMerge(state, target, author, { squash, noFf });
    }

    case 'rebase': {
      const target = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitRebase(state, target, author);
    }

    case 'fetch': {
      const remote = subArgs.find((a) => !a.startsWith('-')) ?? 'origin';
      return gitFetch(state, remote);
    }

    case 'pull': {
      const useRebase = subArgs.includes('--rebase') || subArgs.includes('-r');
      const positional = subArgs.filter((a) => !a.startsWith('-'));
      const remote = positional[0] ?? 'origin';
      const branch = positional[1];
      if (useRebase) {
        return gitPullRebase(state, remote, branch, author);
      }
      return gitPull(state, remote, branch, author);
    }

    case 'push': {
      const setUpstream = subArgs.includes('-u') || subArgs.includes('--set-upstream');
      const pushTags = subArgs.includes('--tags');
      const force = subArgs.includes('--force') || subArgs.includes('-f');
      const forceWithLease = subArgs.includes('--force-with-lease');
      const deleteIdx = subArgs.findIndex((a) => a === '--delete' || a === '-d');

      const positional = subArgs.filter((a) => !a.startsWith('-'));
      const remote = positional[0] ?? 'origin';
      let refArg: string | undefined = positional[1];
      let deleteBranch: string | undefined;

      if (deleteIdx !== -1) {
        deleteBranch = positional[1] ?? subArgs[deleteIdx + 1];
        refArg = undefined;
      } else if (refArg && refArg.startsWith(':') && refArg.length > 1) {
        deleteBranch = refArg.slice(1);
        refArg = undefined;
      }

      return gitPush(state, remote, refArg, setUpstream, pushTags, {
        force,
        forceWithLease,
        deleteBranch,
      });
    }

    case 'stash':
      return gitStash(state, subArgs);

    case 'tag':
      return gitTag(state, subArgs);

    case 'cherry-pick': {
      if (subArgs.includes('--abort')) {
        return gitMergeAbort(state);
      }
      const target = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitCherryPick(state, target, author);
    }

    case 'revert': {
      if (subArgs.includes('--abort')) {
        return gitMergeAbort(state);
      }
      const target = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitRevert(state, target, author);
    }

    case 'bisect':
      return gitBisect(state, subArgs);

    case 'clean':
      return gitClean(state, subArgs);

    case 'grep':
      return gitGrep(state, subArgs);

    case 'reflog':
      return gitReflog(state);

    case 'show': {
      const target = subArgs.find((a) => !a.startsWith('-')) ?? 'HEAD';
      return gitShow(state, target);
    }

    case 'blame': {
      const file = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitBlame(state, file);
    }

    case 'mv': {
      const positional = subArgs.filter((a) => !a.startsWith('-'));
      return gitMv(state, positional[0] ?? '', positional[1] ?? '');
    }

    case 'rm': {
      const cached = subArgs.includes('--cached');
      const files = subArgs.filter((a) => !a.startsWith('-'));
      return gitRm(state, files, cached);
    }

    case 'diff': {
      const staged = subArgs.includes('--staged') || subArgs.includes('--cached');
      const stat = subArgs.includes('--stat');
      const positional = subArgs.filter((a) => !a.startsWith('-'));
      if (positional.length >= 2) {
        return gitDiff(state, false, { refA: positional[0], refB: positional[1], stat });
      }
      if (positional.length === 1) {
        return gitDiff(state, staged, { filePath: positional[0], stat });
      }
      return gitDiff(state, staged, { stat });
    }

    case 'log': {
      const oneline = subArgs.includes('--oneline');
      const all = subArgs.includes('--all');
      const graph = subArgs.includes('--graph');
      const stat = subArgs.includes('--stat');
      let limit: number | undefined;
      let grep: string | undefined;
      let authorFilter: string | undefined;

      for (let i = 0; i < subArgs.length; i++) {
        const a = subArgs[i];
        if (a === '-n' && subArgs[i + 1]) {
          const parsed = Number.parseInt(subArgs[i + 1], 10);
          if (!Number.isNaN(parsed) && parsed > 0) limit = parsed;
        } else if (a.startsWith('--grep=')) {
          grep = a.slice('--grep='.length);
        } else if (a === '--grep' && subArgs[i + 1]) {
          grep = subArgs[i + 1];
        } else if (a.startsWith('--author=')) {
          authorFilter = a.slice('--author='.length);
        } else if (a === '--author' && subArgs[i + 1]) {
          authorFilter = subArgs[i + 1];
        }
      }
      return gitLog(state, { oneline, all, graph, stat, limit, grep, author: authorFilter });
    }

    case 'restore': {
      const staged = subArgs.includes('--staged');
      let sourceRef: string | undefined;
      const files: string[] = [];
      for (let i = 0; i < subArgs.length; i++) {
        const arg = subArgs[i];
        if (arg === '--staged') continue;
        if (arg.startsWith('--source=')) {
          sourceRef = arg.slice('--source='.length);
          continue;
        }
        if (arg === '--source' || arg === '-s') {
          sourceRef = subArgs[i + 1];
          i += 1;
          continue;
        }
        if (arg.startsWith('-s') && arg.length > 2) {
          sourceRef = arg.slice(2);
          continue;
        }
        if (!arg.startsWith('-')) {
          files.push(arg);
        }
      }
      return gitRestore(state, files, staged, sourceRef);
    }

    case 'reset': {
      const isSoft = subArgs.includes('--soft');
      const isHard = subArgs.includes('--hard');
      const isMixed = subArgs.includes('--mixed');
      const positional = subArgs.filter((a) => !a.startsWith('-'));

      if (isSoft || isHard || isMixed) {
        const mode = isSoft ? 'soft' : isHard ? 'hard' : 'mixed';
        const targetRef = positional[0] ?? 'HEAD';
        return gitReset(state, mode, targetRef);
      }

      if (
        positional.length === 1 &&
        (positional[0].includes('~') ||
          positional[0].includes('^') ||
          positional[0].startsWith('HEAD@'))
      ) {
        return gitReset(state, 'mixed', positional[0]);
      }

      const files = positional.filter((a) => a !== 'HEAD');
      return gitRestore(state, files.length > 0 ? files : ['.'], true);
    }

    default: {
      const suggestions: Record<string, string> = {
        comit: 'git commit -m "メッセージ"',
        staus: 'git status',
        stauts: 'git status',
        brach: 'git branch',
        swich: 'git switch',
        marge: 'git merge',
        puhs: 'git push',
        pul: 'git pull',
        stsh: 'git stash',
        tga: 'git tag',
        rebse: 'git rebase',
        revrt: 'git revert',
        reflg: 'git reflog',
        bisct: 'git bisect start',
        clen: 'git clean -n',
        grp: 'git grep <検索語>',
      };
      const hint = suggestions[sub];
      return {
        state,
        lines: [
          { text: `git: '${sub}' is not a git command. See 'help'.`, tone: 'error' },
          ...(hint ? [{ text: `もしかして: ${hint}`, tone: 'warning' as const }] : []),
        ],
        exitCode: 1,
        action: 'other',
      };
    }
  }
}
