import { useEffect, useRef, useState, type RefObject } from 'react';
import { CornerDownLeft, PencilLine, Play, Terminal as TerminalIcon, Trash2 } from 'lucide-react';
import { getCurrentBranch, type GitRepoState, type TerminalLine } from '../git/index.ts';

/** ターミナル下部に並べるクイック入力チップ */
export interface QuickCommandChip {
  label: string;
  command: string;
  /** trueならタップで即実行、falseなら入力欄にセットしてカーソル移動 */
  executeImmediately?: boolean;
}

export interface TerminalEntry {
  id: string;
  prompt?: string;
  command?: string;
  lines: TerminalLine[];
}

interface TerminalPanelProps {
  repoState: GitRepoState;
  entries: TerminalEntry[];
  quickChips: QuickCommandChip[];
  inputValue: string;
  onInputChange: (value: string) => void;
  inputRef?: RefObject<HTMLInputElement | null>;
  onExecuteCommand: (command: string) => void;
  onClear: () => void;
}

const TONE_CLASS: Record<NonNullable<TerminalLine['tone']>, string> = {
  default: 'text-[#e6edf3]',
  muted: 'text-[#8b949e]',
  success: 'text-[#3fb950]',
  error: 'text-[#f85149]',
  warning: 'text-[#e3b341]',
  info: 'text-[#58a6ff]',
  'diff-add': 'text-[#3fb950] bg-[#2ea043]/10',
  'diff-del': 'text-[#f85149] bg-[#f85149]/10',
  'diff-hunk': 'text-[#79c0ff]',
  command: 'text-[#e6edf3] font-semibold',
};

const GIT_SUBCOMMANDS = [
  'status',
  'add',
  'commit',
  'diff',
  'branch',
  'switch',
  'checkout',
  'merge',
  'rebase',
  'fetch',
  'pull',
  'push',
  'stash',
  'tag',
  'cherry-pick',
  'revert',
  'reset',
  'restore',
  'reflog',
  'log',
  'show',
  'blame',
  'mv',
  'rm',
  'bisect',
  'clean',
  'grep',
];

/** Git CLI風の出力・履歴・Tab補完・クイック入力チップを備えた疑似ターミナル */
export function TerminalPanel({
  repoState,
  entries,
  quickChips,
  inputValue,
  onInputChange,
  inputRef: externalInputRef,
  onExecuteCommand,
  onClear,
}: TerminalPanelProps) {
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState<number>(-1);
  const outputRef = useRef<HTMLDivElement>(null);
  const internalInputRef = useRef<HTMLInputElement>(null);
  const activeInputRef = externalInputRef ?? internalInputRef;

  const currentBranch = getCurrentBranch(repoState) ?? 'detached';

  useEffect(() => {
    if (outputRef.current) {
      outputRef.current.scrollTop = outputRef.current.scrollHeight;
    }
  }, [entries]);

  const submitCommand = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setHistory((prev) => [trimmed, ...prev.slice(0, 49)]);
    setHistoryIndex(-1);
    onInputChange('');
    onExecuteCommand(trimmed);
  };

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitCommand(inputValue);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (history.length === 0) return;
      const nextIdx = Math.min(history.length - 1, historyIndex + 1);
      setHistoryIndex(nextIdx);
      onInputChange(history[nextIdx]);
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (historyIndex <= 0) {
        setHistoryIndex(-1);
        onInputChange('');
      } else {
        const nextIdx = historyIndex - 1;
        setHistoryIndex(nextIdx);
        onInputChange(history[nextIdx]);
      }
      return;
    }

    // Tab 補完（サブコマンド・ブランチ名・タグ名・ファイル名）
    if (e.key === 'Tab') {
      e.preventDefault();
      const parts = inputValue.split(' ');
      if (parts.length === 2 && parts[0] === 'git') {
        const prefix = parts[1];
        const match = GIT_SUBCOMMANDS.find((s) => s.startsWith(prefix));
        if (match) {
          onInputChange(`git ${match} `);
        }
      } else if (parts.length >= 3 && parts[0] === 'git') {
        const last = parts[parts.length - 1];
        const candidates = [
          ...Object.keys(repoState.branches),
          ...Object.keys(repoState.tags),
          ...Object.keys(repoState.workingDir),
        ];
        const match = candidates.find((c) => c.startsWith(last));
        if (match) {
          parts[parts.length - 1] = match;
          onInputChange(parts.join(' '));
        }
      }
    }
  };

  const handleChipClick = (chip: QuickCommandChip) => {
    if (chip.executeImmediately) {
      submitCommand(chip.command);
      activeInputRef.current?.focus();
      return;
    }
    onInputChange(chip.command);
    requestAnimationFrame(() => {
      const el = activeInputRef.current;
      if (!el) return;
      el.focus();
      const quoteIdx = chip.command.lastIndexOf('""');
      if (quoteIdx !== -1) {
        el.setSelectionRange(quoteIdx + 1, quoteIdx + 1);
      } else {
        const len = chip.command.length;
        el.setSelectionRange(len, len);
      }
    });
  };

  return (
    <div className="flex h-full min-h-[360px] flex-col overflow-hidden rounded-lg border border-[#30363d] bg-[#010409]">
      {/* ターミナルヘッダー */}
      <div className="flex items-center justify-between gap-2 border-b border-[#30363d] bg-[#161b22] px-3 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <TerminalIcon className="h-4 w-4 shrink-0 text-[#3fb950]" />
          <span className="text-xs font-semibold text-[#e6edf3]">Git ターミナル</span>
          <span className="truncate rounded-full border border-[#30363d] bg-[#0d1117] px-2 py-0.2 font-mono text-[11px] text-[#79c0ff]">
            {currentBranch}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => submitCommand('git status')}
            className="rounded border border-[#30363d] bg-[#21262d] px-2 py-0.5 font-mono text-[11px] text-[#c9d1d9] hover:bg-[#30363d] transition-colors"
          >
            status
          </button>
          <button
            type="button"
            onClick={onClear}
            title="ターミナル出力をクリア"
            className="rounded border border-[#30363d] bg-[#21262d] p-1 text-[#8b949e] hover:text-[#e6edf3] transition-colors"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* ログ出力エリア */}
      <div
        ref={outputRef}
        onClick={() => activeInputRef.current?.focus()}
        className="flex-1 overflow-y-auto p-3 font-mono text-xs leading-5 space-y-2.5 cursor-text"
      >
        {entries.map((entry) => (
          <div key={entry.id} className="space-y-0.5 animate-term-entry">
            {entry.command && (
              <div className="flex flex-wrap items-baseline gap-1.5 break-all">
                <span className="text-[#3fb950] font-semibold">
                  {entry.prompt ?? `you@gitrole:~/${repoState.repoName}$`}
                </span>
                <span className="text-[#e6edf3] font-semibold">{entry.command}</span>
              </div>
            )}
            {entry.lines.map((line, i) => (
              <div
                key={i}
                className={`whitespace-pre-wrap break-words ${
                  TONE_CLASS[line.tone ?? 'default']
                }`}
              >
                {line.text || '\u00A0'}
              </div>
            ))}
          </div>
        ))}
      </div>

      {/* クイック入力チップ（スマホ＆キーボード併用で快適操作） */}
      {quickChips.length > 0 && (
        <div
          id="terminal-quick-chips"
          className="border-t border-[#21262d] bg-[#0d1117] px-2.5 py-2"
        >
          <div className="mb-1.5 flex items-center justify-between text-[10px] text-[#8b949e]">
            <span>クイックコマンド（タップで即実行 / 入力補助）</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {quickChips.map((chip) => (
              <button
                key={chip.label}
                type="button"
                onClick={() => handleChipClick(chip)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-mono text-[11px] active:scale-[0.97] transition-all ${
                  chip.executeImmediately
                    ? 'border-[#30363d] bg-[#161b22] text-[#e6edf3] hover:border-[#3fb950] hover:bg-[#238636]/15'
                    : 'border-[#30363d] bg-[#161b22] text-[#79c0ff] hover:border-[#58a6ff] hover:bg-[#1f6feb]/15'
                }`}
              >
                {chip.executeImmediately ? (
                  <Play className="h-2.5 w-2.5 text-[#3fb950]" />
                ) : (
                  <PencilLine className="h-2.5 w-2.5 text-[#58a6ff]" />
                )}
                <span>{chip.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* コマンド入力欄 */}
      <form
        onSubmit={handleFormSubmit}
        className="flex items-center gap-2 border-t border-[#30363d] bg-[#0d1117] px-3 py-2"
      >
        <span className="shrink-0 font-mono text-xs font-semibold text-[#3fb950] select-none">
          ({currentBranch})$
        </span>
        <input
          ref={activeInputRef}
          id="terminal-command-input"
          type="text"
          value={inputValue}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="git status / git add . / git rebase main ..."
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          className="min-w-0 flex-1 bg-transparent font-mono text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:outline-none"
        />
        <button
          id="terminal-run-btn"
          type="submit"
          className="inline-flex shrink-0 items-center gap-1 rounded-md bg-[#238636] px-2.5 py-1 text-xs font-semibold text-white hover:bg-[#2ea043] active:scale-[0.97] transition-all"
        >
          <CornerDownLeft className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">実行</span>
        </button>
      </form>
    </div>
  );
}
