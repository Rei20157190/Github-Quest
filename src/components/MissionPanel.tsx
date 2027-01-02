import { useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Compass,
  Lightbulb,
  RotateCcw,
} from 'lucide-react';
import type { StageDefinition, StageEvaluation } from '../game/stages.ts';
import { RichInlineText } from './RichInlineText.tsx';

interface MissionPanelProps {
  stage: StageDefinition;
  evaluation: StageEvaluation;
  revealedHints: number;
  hintsUsed: number;
  commandsCount: number;
  isBotBusy: boolean;
  onRevealNextHint: () => void;
  onOpenBriefing: () => void;
  onStartTutorial: () => void;
  onResetStage: () => void;
}

/** ステージ実行中に上部へ表示するミッション目標・リアルタイム進捗・解説/操作ガイド/ヒントパネル */
export function MissionPanel({
  stage,
  evaluation,
  revealedHints,
  hintsUsed,
  commandsCount,
  isBotBusy,
  onRevealNextHint,
  onOpenBriefing,
  onStartTutorial,
  onResetStage,
}: MissionPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const doneCount = evaluation.items.filter((i) => i.done).length;
  const totalCount = evaluation.items.length;
  const hasMoreHints = revealedHints < stage.hints.length;

  return (
    <section
      id="mission-panel-root"
      aria-label="ミッション目標"
      className="rounded-lg border border-[#30363d] bg-[#161b22] overflow-hidden"
    >
      {/* ミッションヘッダー */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 sm:px-4 bg-[#1c2128]/70">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex min-w-0 items-center gap-2 text-left"
        >
          {expanded ? (
            <ChevronUp className="h-4 w-4 shrink-0 text-[#8b949e]" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0 text-[#8b949e]" />
          )}
          <span className="font-mono text-xs font-bold text-[#58a6ff] shrink-0">
            STAGE {stage.code}
          </span>
          {stage.isBoss && (
            <span className="rounded border border-[#f0883e]/50 bg-[#f0883e]/15 px-1.5 py-0.2 text-[10px] font-bold text-[#f0883e] shrink-0">
              BOSS
            </span>
          )}
          <span className="truncate text-xs sm:text-sm font-bold text-[#e6edf3]">
            {stage.title}
          </span>
          <span className="shrink-0 rounded-full border border-[#30363d] bg-[#0d1117] px-2 py-0.2 font-mono text-[11px] text-[#3fb950] tabular-nums">
            {doneCount} / {totalCount}
          </span>
          <span className="hidden md:inline shrink-0 rounded-full border border-[#30363d] bg-[#0d1117] px-2 py-0.2 font-mono text-[10px] text-[#8b949e] tabular-nums">
            コマンド {commandsCount}回
          </span>
        </button>

        <div className="flex flex-wrap items-center gap-1.5">
          {isBotBusy && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#388bfd]/40 bg-[#1f6feb]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#79c0ff]">
              <span>Bot対応中</span>
              <span className="inline-flex gap-0.5">
                <span className="h-1 w-1 rounded-full bg-[#79c0ff] animate-loading-dot-1" />
                <span className="h-1 w-1 rounded-full bg-[#79c0ff] animate-loading-dot-2" />
                <span className="h-1 w-1 rounded-full bg-[#79c0ff] animate-loading-dot-3" />
              </span>
            </span>
          )}

          <button
            id="open-briefing-btn"
            type="button"
            onClick={onOpenBriefing}
            title="ステージ解説をもう一度読む（★評価は減りません）"
            className="inline-flex items-center gap-1 rounded-md border border-[#30363d] bg-[#21262d] px-2 py-1 text-xs font-medium text-[#c9d1d9] hover:border-[#58a6ff] hover:text-[#e6edf3] active:scale-[0.98] transition-all"
          >
            <BookOpen className="h-3.5 w-3.5 text-[#79c0ff]" />
            <span className="hidden sm:inline">解説</span>
          </button>

          <button
            id="start-tutorial-btn"
            type="button"
            onClick={onStartTutorial}
            title="押す場所を暗転ハイライトで案内します（★評価は減りません）"
            className="inline-flex items-center gap-1 rounded-md border border-[#388bfd]/50 bg-[#1f6feb]/15 px-2 py-1 text-xs font-medium text-[#79c0ff] hover:bg-[#1f6feb]/25 active:scale-[0.98] transition-all"
          >
            <Compass className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">操作ガイド</span>
          </button>

          <button
            id="reveal-hint-btn"
            type="button"
            disabled={!hasMoreHints}
            onClick={onRevealNextHint}
            className="inline-flex items-center gap-1 rounded-md border border-[#d29922]/50 bg-[#d29922]/15 px-2 py-1 text-xs font-medium text-[#e3b341] hover:bg-[#d29922]/25 disabled:opacity-40 disabled:cursor-not-allowed active:scale-[0.98] transition-all"
          >
            <Lightbulb className="h-3.5 w-3.5" />
            <span>
              {hasMoreHints
                ? revealedHints === 0
                  ? 'ヒント'
                  : `ヒント (${revealedHints}/${stage.hints.length})`
                : '全ヒント'}
            </span>
          </button>

          <button
            id="reset-stage-btn"
            type="button"
            onClick={onResetStage}
            title="このステージのリポジトリ状態を最初に戻す"
            className="inline-flex items-center gap-1 rounded-md border border-[#30363d] bg-[#21262d] px-2 py-1 text-xs text-[#8b949e] hover:text-[#e6edf3] active:scale-[0.98] transition-all"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span className="hidden md:inline">やり直す</span>
          </button>
        </div>
      </div>

      {/* 展開ボディ */}
      {expanded && (
        <div className="border-t border-[#21262d] px-3.5 py-3 sm:px-4 space-y-2.5 animate-tab-enter">
          <p className="whitespace-pre-line text-xs leading-relaxed text-[#c9d1d9]">
            <RichInlineText text={stage.story} />
          </p>

          {/* リアルタイム自動判定チェックリスト */}
          <ul id="mission-checklist" className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {evaluation.items.map((item) => (
              <li
                key={item.id}
                className={`flex items-start gap-2 rounded-md border px-2.5 py-1.5 text-xs transition-colors ${
                  item.done
                    ? 'border-[#238636]/50 bg-[#238636]/15 text-[#aff5b4]'
                    : 'border-[#21262d] bg-[#0d1117]/80 text-[#c9d1d9]'
                }`}
              >
                {item.done ? (
                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#3fb950] animate-check-pop" />
                ) : (
                  <Circle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#6e7681]" />
                )}
                <span>
                  <RichInlineText text={item.label} />
                </span>
              </li>
            ))}
          </ul>

          {/* 開封済みヒント一覧 */}
          {revealedHints > 0 && (
            <div className="rounded-md border border-[#d29922]/40 bg-[#d29922]/10 p-3 space-y-1.5 animate-fade-slide-in">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-[#e3b341]">
                <span>ヒント（使用回数: {hintsUsed} 回）</span>
                <span>未使用で★★★ / 1回で★★☆ / 2回以上で★☆☆</span>
              </div>
              <ol className="space-y-1 text-xs text-[#e6edf3]">
                {stage.hints.slice(0, revealedHints).map((hint, i) => (
                  <li key={i} className="leading-relaxed">
                    <RichInlineText text={hint} />
                  </li>
                ))}
              </ol>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
