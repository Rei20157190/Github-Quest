import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Columns2,
  FileCode2,
  Rows2,
} from 'lucide-react';
import type { DiffLine, FileDiff } from '../git/index.ts';

interface UnifiedDiffViewerProps {
  diffs: FileDiff[];
  emptyMessage?: string;
}

interface SplitDiffRow {
  left: DiffLine | null;
  right: DiffLine | null;
}

/** 連続する削除行ブロックと追加行ブロックを左右ペアへ整列させる */
function buildSplitRows(lines: DiffLine[]): SplitDiffRow[] {
  const rows: SplitDiffRow[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    if (line.type === 'context') {
      rows.push({ left: line, right: line });
      i++;
      continue;
    }

    const dels: DiffLine[] = [];
    const adds: DiffLine[] = [];
    while (i < lines.length && lines[i].type === 'del') {
      dels.push(lines[i++]);
    }
    while (i < lines.length && lines[i].type === 'add') {
      adds.push(lines[i++]);
    }

    const maxLen = Math.max(dels.length, adds.length);
    for (let k = 0; k < maxLen; k++) {
      rows.push({
        left: dels[k] ?? null,
        right: adds[k] ?? null,
      });
    }
  }

  return rows;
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

/** GitHub の Files changed と同等の行番号付き Diff ビューア（Unified / Split 並べて比較対応） */
export function UnifiedDiffViewer({
  diffs,
  emptyMessage = '表示するファイル差分はありません。',
}: UnifiedDiffViewerProps) {
  const [collapsedFiles, setCollapsedFiles] = useState<Record<string, boolean>>({});
  const [viewMode, setViewMode] = useState<'unified' | 'split'>('unified');

  if (diffs.length === 0) {
    return (
      <div className="rounded-lg border border-[#30363d] bg-[#161b22] px-4 py-8 text-center text-sm text-[#8b949e]">
        {emptyMessage}
      </div>
    );
  }

  const totalAdditions = diffs.reduce((acc, d) => acc + d.additions, 0);
  const totalDeletions = diffs.reduce((acc, d) => acc + d.deletions, 0);
  const allCollapsed = diffs.every((d) => Boolean(collapsedFiles[d.filePath]));

  const toggleCollapse = (filePath: string) => {
    setCollapsedFiles((prev) => ({ ...prev, [filePath]: !prev[filePath] }));
  };

  const toggleAllCollapsed = () => {
    if (allCollapsed) {
      setCollapsedFiles({});
    } else {
      const next: Record<string, boolean> = {};
      for (const d of diffs) next[d.filePath] = true;
      setCollapsedFiles(next);
    }
  };

  return (
    <div className="space-y-3">
      {/* 変更ファイルサマリー＆Unified/Split切替バー */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#30363d] bg-[#161b22] px-3.5 py-2 text-xs text-[#8b949e]">
        <div className="flex flex-wrap items-center gap-2.5">
          <div>
            <span className="font-semibold text-[#e6edf3]">{diffs.length}</span> 件のファイルを変更
          </div>
          <div className="flex items-center gap-1.5 font-mono">
            <span className="font-semibold text-[#3fb950]">+{totalAdditions}</span>
            <span className="font-semibold text-[#f85149]">-{totalDeletions}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {diffs.length >= 2 && (
            <button
              type="button"
              onClick={toggleAllCollapsed}
              className="rounded border border-[#30363d] bg-[#0d1117] px-2 py-0.5 text-[11px] text-[#8b949e] hover:text-[#e6edf3] transition-colors"
            >
              {allCollapsed ? 'すべて展開' : 'すべて折りたたむ'}
            </button>
          )}
          <div className="inline-flex rounded-md border border-[#30363d] bg-[#0d1117] p-0.5 text-[11px]">
            <button
              id="diff-view-unified-btn"
              type="button"
              onClick={() => setViewMode('unified')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                viewMode === 'unified'
                  ? 'bg-[#21262d] text-[#e6edf3]'
                  : 'text-[#8b949e] hover:text-[#e6edf3]'
              }`}
            >
              <Rows2 className="h-3 w-3" />
              <span>Unified</span>
            </button>
            <button
              id="diff-view-split-btn"
              type="button"
              onClick={() => setViewMode('split')}
              className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                viewMode === 'split'
                  ? 'bg-[#21262d] text-[#79c0ff]'
                  : 'text-[#8b949e] hover:text-[#e6edf3]'
              }`}
            >
              <Columns2 className="h-3 w-3" />
              <span>Split</span>
            </button>
          </div>
        </div>
      </div>

      {/* ファイルごとの Diff カード */}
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
                <span
                  className={`shrink-0 rounded border px-1.5 py-0.2 text-[10px] font-semibold ${statusLabel.cls}`}
                >
                  {statusLabel.text}
                </span>
              </div>
              <div className="flex shrink-0 items-center gap-2 font-mono text-xs">
                <span className="text-[#3fb950]">+{fileDiff.additions}</span>
                <span className="text-[#f85149]">-{fileDiff.deletions}</span>
                <DiffStatBlocks additions={fileDiff.additions} deletions={fileDiff.deletions} />
              </div>
            </button>

            {/* Diff 本体（Unified または Split 並べて比較） */}
            {!isCollapsed && (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse font-mono text-xs leading-5">
                  <tbody>
                    {fileDiff.hunks.map((hunk, hIdx) =>
                      viewMode === 'split' ? (
                        <SplitHunkRows key={`${fileDiff.filePath}-${hIdx}`} hunk={hunk} />
                      ) : (
                        <UnifiedHunkRows key={`${fileDiff.filePath}-${hIdx}`} hunk={hunk} />
                      ),
                    )}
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

function UnifiedHunkRows({ hunk }: { hunk: FileDiff['hunks'][number] }) {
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

function SplitHunkRows({ hunk }: { hunk: FileDiff['hunks'][number] }) {
  const pairs = buildSplitRows(hunk.lines);

  return (
    <>
      <tr className="bg-[#388bfd]/12 text-[#79c0ff]">
        <td colSpan={4} className="px-3 py-0.5 text-[11px]">
          {hunk.header}
        </td>
      </tr>
      {pairs.map((pair, idx) => {
        const leftIsDel = pair.left?.type === 'del';
        const rightIsAdd = pair.right?.type === 'add';
        const leftBg = !pair.left
          ? 'bg-[#161b22]/70'
          : leftIsDel
            ? 'bg-[#f85149]/15'
            : 'bg-transparent';
        const rightBg = !pair.right
          ? 'bg-[#161b22]/70'
          : rightIsAdd
            ? 'bg-[#2ea043]/15'
            : 'bg-transparent';

        return (
          <tr key={idx}>
            <td
              className={`w-9 select-none border-r border-[#21262d] px-1.5 py-0.5 text-right text-[11px] ${
                leftIsDel ? 'bg-[#f85149]/25 text-[#ff7b72]' : 'text-[#6e7681]'
              }`}
            >
              {pair.left?.oldLine ?? ''}
            </td>
            <td
              className={`w-1/2 border-r border-[#30363d] whitespace-pre px-2 py-0.5 ${leftBg} ${
                leftIsDel ? 'text-[#ffdcd7]' : 'text-[#c9d1d9]'
              }`}
            >
              {pair.left ? `${leftIsDel ? '- ' : '  '}${pair.left.content}` : ''}
            </td>
            <td
              className={`w-9 select-none border-r border-[#21262d] px-1.5 py-0.5 text-right text-[11px] ${
                rightIsAdd ? 'bg-[#2ea043]/25 text-[#56d364]' : 'text-[#6e7681]'
              }`}
            >
              {pair.right?.newLine ?? ''}
            </td>
            <td
              className={`w-1/2 whitespace-pre px-2 py-0.5 ${rightBg} ${
                rightIsAdd ? 'text-[#e6edf3]' : 'text-[#c9d1d9]'
              }`}
            >
              {pair.right ? `${rightIsAdd ? '+ ' : '  '}${pair.right.content}` : ''}
            </td>
          </tr>
        );
      })}
    </>
  );
}
