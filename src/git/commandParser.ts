import {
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
    { text: '  git commit -m "メッセージ"       ステージ済みの変更をコミット', tone: 'default' },
    { text: '  git diff [--staged]              変更差分を表示', tone: 'default' },
    { text: '  git branch [-a | -d <名>]        ブランチ一覧・作成・削除', tone: 'default' },
    { text: '  git switch [-c] <ブランチ>       ブランチ切り替え・新規作成', tone: 'default' },
    { text: '  git checkout [-b] <ブランチ>     ブランチ切り替え・新規作成（従来書式）', tone: 'default' },
    { text: '  git merge <ブランチ>             指定ブランチを現在ブランチへマージ', tone: 'default' },
    { text: '  git fetch [origin]               リモートの最新履歴を取得', tone: 'default' },
    { text: '  git pull [origin <ブランチ>]     リモートの変更を取得してマージ', tone: 'default' },
    { text: '  git push [-u] [origin <参照>]    コミットやタグをリモートへ送信（--tags対応）', tone: 'default' },
    { text: '  git stash [list | pop | drop]    作業中の変更を一時退避・復元', tone: 'default' },
    { text: '  git tag [<名前> | -d <名前>]     リリースタグの作成・一覧・削除', tone: 'default' },
    { text: '  git cherry-pick <ハッシュ>       指定コミットの変更だけを取り込む', tone: 'default' },
    { text: '  git log [--oneline] [--graph] [--all]  コミット履歴を表示', tone: 'default' },
    { text: '  git restore [--staged] <ファイル> 変更やステージングを取り消す', tone: 'default' },
    { text: '  ls / cat <ファイル> / clear      ファイル確認・画面クリア', tone: 'muted' },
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
    const files = Object.keys(state.workingDir).sort();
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
      const mIndex = subArgs.findIndex((a) => a === '-m' || a === '--message');
      let message = '';
      if (mIndex !== -1 && subArgs[mIndex + 1] !== undefined) {
        message = subArgs[mIndex + 1];
      } else {
        // -m"msg" 形式にも対応
        const inlineM = subArgs.find((a) => a.startsWith('-m') && a.length > 2);
        if (inlineM) {
          message = inlineM.slice(2);
        }
      }
      if (!message) {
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
      return gitCommit(state, message, author);
    }

    case 'branch':
      return gitBranch(state, subArgs);

    case 'switch': {
      const createFlag = subArgs.includes('-c') || subArgs.includes('--create');
      const target = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitSwitch(state, target, createFlag);
    }

    case 'checkout': {
      const createFlag = subArgs.includes('-b');
      const target = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitSwitch(state, target, createFlag);
    }

    case 'merge': {
      const target = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitMerge(state, target, author);
    }

    case 'fetch': {
      const remote = subArgs.find((a) => !a.startsWith('-')) ?? 'origin';
      return gitFetch(state, remote);
    }

    case 'pull': {
      const positional = subArgs.filter((a) => !a.startsWith('-'));
      const remote = positional[0] ?? 'origin';
      const branch = positional[1];
      return gitPull(state, remote, branch, author);
    }

    case 'push': {
      const setUpstream = subArgs.includes('-u') || subArgs.includes('--set-upstream');
      const pushTags = subArgs.includes('--tags');
      const positional = subArgs.filter((a) => !a.startsWith('-'));
      const remote = positional[0] ?? 'origin';
      const refArg = positional[1];
      return gitPush(state, remote, refArg, setUpstream, pushTags);
    }

    case 'stash':
      return gitStash(state, subArgs);

    case 'tag':
      return gitTag(state, subArgs);

    case 'cherry-pick': {
      const target = subArgs.find((a) => !a.startsWith('-')) ?? '';
      return gitCherryPick(state, target, author);
    }

    case 'diff': {
      const staged = subArgs.includes('--staged') || subArgs.includes('--cached');
      return gitDiff(state, staged);
    }

    case 'log': {
      const oneline = subArgs.includes('--oneline');
      const all = subArgs.includes('--all');
      const graph = subArgs.includes('--graph');
      let limit: number | undefined;
      const nIdx = subArgs.findIndex((a) => a === '-n');
      if (nIdx !== -1 && subArgs[nIdx + 1]) {
        const parsed = Number.parseInt(subArgs[nIdx + 1], 10);
        if (!Number.isNaN(parsed) && parsed > 0) limit = parsed;
      }
      return gitLog(state, { oneline, all, graph, limit });
    }

    case 'restore': {
      const staged = subArgs.includes('--staged');
      const files = subArgs.filter((a) => !a.startsWith('-'));
      return gitRestore(state, files, staged);
    }

    case 'reset': {
      // git reset / git reset HEAD <file> を unstage として処理
      const files = subArgs.filter((a) => !a.startsWith('-') && a !== 'HEAD');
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
      };
      const hint = suggestions[sub];
      return {
        state,
        lines: [
          { text: `git: '${sub}' is not a git command. See 'help'.`, tone: 'error' },
          ...(hint
            ? [{ text: `もしかして: ${hint}`, tone: 'warning' as const }]
            : []),
        ],
        exitCode: 1,
        action: 'other',
      };
    }
  }
}
