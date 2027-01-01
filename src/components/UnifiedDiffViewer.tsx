import { useState } from 'react';
import { ChevronDown, ChevronRight, FileCode2 } from 'lucide-react';
import type { FileDiff } from '../git/index.ts';

interface UnifiedDiffViewerProps {
  diffs: FileDiff[];
  emptyMessage?: string;
}

/** 変更行数の比率をGitHub風の5マスブロックで可視化する */
function DiffStatBlocks({ additions, deletions }: { additions: number; deletions: number }) {
  const total = additions + deletions;
  if (total === 0) return null;
  const slots = 5;
  const addSlots =
    additions === 0 ? 0 : deletions === 0 ? slots : Math.max(1, Math.round((additions / total) * slots));
  const delSlots = Math.min(slots - addSlots, deletions > 0 ? Math.max(1, slots - addSlots) : 0);
  const neutralSlots = Math.max(0, slots - addSlots - delSlots);

  return (
    <span className="inline-flex items-center gap-0.5" aria-hidden="true">
      {Array.from({ length: addSlots }).map((_, idx) => (
        <span key={`a-${idx}`} className="h-2 w-2 rounded-[1px] bg-[#3fb950]" />
      ))}
      {Array.from({ length: delSlots }).map((_, idx) => (
        <span key={`d-${idx}`} className="h-2 w-2 rounded-[1px] bg-[#f85149]" />
      ))}
      {Array.from({ length: neutralSlots }).map((_, idx) => (
        <span key={`n-${idx}`} className="h-2 w-2 rounded-[1px] bg-[#30363d]" />
      ))}
    </span>
  );
}

/** GitHubの Files changed と同等の行番号付き Unified Diff ビューア */
export function UnifiedDiffViewer({
  diffs,
  emptyMessage = '表示するファイル差分はありません。',
}: UnifiedDiffViewerProps) {
  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});

  if (diffs.length === 0) {
    return (
      <div className="rounded-lg border border-[#30363d] bg-[#161b22] px-4 py-8 text-center text-sm text-[#8b949e]">
        {emptyMessage}
      </div>
    );
  }

  const totalAdditions = diffs.reduce((acc, d) => acc + d.additions, 0);
  const totalDeletions = diffs.reduce((acc, d) => acc + d.deletions, 0);

  const toggleCollapse = (filePath: string) => {
    setCollapsedFiles((prev) => ({ ...prev, [filePath]: !prev[filePath] }));
  };

  return (
    <div className="space-y-3">
      {/* 変更ファイルサマリーバー */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#30363d] bg-[#161b22] px-3.5 py-2 text-xs text-[#8b949e]">
        <div>
          <span className="font-semibold text-[#e6edf3]">{diffs.length}</span> 件のファイルを変更
        </div>
        <div className="flex items-center gap-2 font-mono">
          <span className="font-semibold text-[#3fb950]">+{totalAdditions}</span>
          <span className="font-semibold text-[#f85149]">-{totalDeletions}</span>
        </div>
      </div>

      {/* ファイルごとの Unified Diff カード */}
      {diffs.map((fileDiff) => {
        const isCollapsed = Boolean(collapsedFiles[fileDiff.filePath]);
        const statusLabel =
          fileDiff.status === 'added'
            ? { text: '追加', cls: 'border-[#3fb950]/40 bg-[#238636]/20 text-[#56d364]' }
            : fileDiff.status === 'deleted'
              ? { text: '削除', cls: 'border-[#f85149]/40 bg-[#da3633]/20 text-[#ff7b72]' }
              : { text: '変更', cls: 'border-[#d29922]/40 bg-[#d29922]/15 text-[#e3b341]' };

        return (
          <div
            key={fileDiff.filePath}
            className="overflow-hidden rounded-lg border border-[#30363d] bg-[#0d1117]"
          >
            {/* ファイルヘッダー */}
            <button
              type="button"
              onClick={() => toggleCollapse(fileDiff.filePath)}
              className="flex w-full items-center justify-between gap-2 border-b border-[#30363d] bg-[#161b22] px-3 py-2 text-left hover:bg-[#1c2128] transition-colors"
            >
              <div className="flex min-w-0 items-center gap-2">
                {isCollapsed ? (
                  <ChevronRight className="h-4 w-4 shrink-0 text-[#8b949e]" />
                ) : (
                  <ChevronDown className="h-4 w-4 shrink-0 text-[#8b949e]" />
                )}
                <FileCode2 className="h-4 w-4 shrink-0 text-[#8b949e]" />
                <span className="truncate font-mono text-xs font-medium text-[#e6edf3]">
                  {fileDiff.filePath}
                </span>
                <span className={`shrink-0 rounded border px-1.5 py-0.2 text-[10px] font-semibold ${statusLabel.cls}`}>
                  {statusLabel.text}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 font-mono text-xs">
                <span className="text-[#3fb950]">+{fileDiff.additions}</span>
                <span className="text-[#f85149]">-{fileDiff.deletions}</span>
                <DiffStatBlocks additions={fileDiff.additions} deletions={fileDiff.deletions} />
              </div>
            </button>

            {/* Unified Diff 本体 */}
            {!isCollapsed && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse font-mono text-xs leading-5">
                  <tbody>
                    {fileDiff.hunks.map((hunk, hIdx) => (
                      <HunkRows key={`${fileDiff.filePath}-${hIdx}`} hunk={hunk} />
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function HunkRows({ hunk }: { hunk: FileDiff['hunks'][number] }) {
  return (
    <>
      <tr className="bg-[#388bfd]/12 text-[#8b949e]">
        <td className="w-10 select-none border-r border-[#21262d] px-2 py-0.5 text-right text-[11px]">
          ...
        </td>
        <td className="w-10 select-none border-r border-[#21262d] px-2 py-0.5 text-right text-[11px]">
          ...
        </td>
        <td colSpan={2} className="px-3 py-0.5 text-[11px] text-[#79c0ff]">
          {hunk.header}
        </td>
      </tr>
      {hunk.lines.map((line, idx) => {
        const isAdd = line.type === 'add';
        const isDel = line.type === 'del';
        const rowBg = isAdd
          ? 'bg-[#2ea043]/15'
          : isDel
            ? 'bg-[#f85149]/15'
            : 'bg-transparent';
        const gutterBg = isAdd
          ? 'bg-[#2ea043]/25 text-[#56d364]'
          : isDel
            ? 'bg-[#f85149]/25 text-[#ff7b72]'
            : 'text-[#6e7681]';
        const marker = isAdd ? '+' : isDel ? '-' : ' ';
        const textCls = isAdd
          ? 'text-[#e6edf3]'
          : isDel
            ? 'text-[#ffdcd7]'
            : 'text-[#c9d1d9]';

        return (
          <tr key={idx} className={rowBg}>
            <td
              className={`w-10 select-none border-r border-[#21262d] px-2 py-0.5 text-right text-[11px] ${gutterBg}`}
            >
              {line.oldLine ?? ''}
            </td>
            <td
              className={`w-10 select-none border-r border-[#21262d] px-2 py-0.5 text-right text-[11px] ${gutterBg}`}
            >
              {line.newLine ?? ''}
            </td>
            <td
              className={`w-5 select-none pl-2 pr-1 py-0.5 font-semibold ${
                isAdd ? 'text-[#3fb950]' : isDel ? 'text-[#f85149]' : 'text-[#6e7681]'
              }`}
            >
              {marker}
            </td>
            <td className={`whitespace-pre pr-4 py-0.5 ${textCls}`}>{line.content}</td>
          </tr>
        );
      })}
    </>
  );
}
