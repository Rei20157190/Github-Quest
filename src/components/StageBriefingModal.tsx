import { useEffect } from 'react';
import {
  ArrowRight,
  BookOpen,
  Compass,
  Lightbulb,
  Play,
  Terminal,
  X,
} from 'lucide-react';
import { getStageBriefing } from '../game/stageGuides.ts';
import type { StageDefinition } from '../game/stages.ts';
import { RichInlineText } from './RichInlineText.tsx';
import { RoleBadge } from './RoleBadge.tsx';

interface StageBriefingModalProps {
  stage: StageDefinition;
  onStartWithTutorial: () => void;
  onStartDirect: () => void;
}

/**
 * 各ステージ開始時に表示する「説明を読むパート」モーダル。
 * 現場状況・実務で重要な理由・操作のポイント・学習コマンドを丁寧に提示し、
 * 「スポットライト案内付きで始める」か「そのまま挑戦する」かを選べる。
 */
export function StageBriefingModal({
  stage,
  onStartWithTutorial,
  onStartDirect,
}: StageBriefingModalProps) {
  const briefing = getStageBriefing(stage);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onStartDirect();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onStartDirect]);

  return (
    <div
      id="stage-briefing-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="stage-briefing-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3 sm:p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-xl border border-[#30363d] bg-[#161b22] shadow-2xl animate-modal-pop">
        {/* ヘッダー */}
        <div className="flex items-start justify-between gap-3 border-b border-[#30363d] bg-[#0d1117] px-4 py-3.5 sm:px-5">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded border border-[#388bfd]/50 bg-[#1f6feb]/20 px-2 py-0.5 font-mono text-[11px] font-bold text-[#79c0ff]">
                <BookOpen className="h-3 w-3" />
                STAGE {stage.code} 解説
              </span>
              {stage.isBoss && (
                <span className="rounded border border-[#f0883e]/50 bg-[#f0883e]/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#f0883e]">
                  BOSS
                </span>
              )}
              <RoleBadge role={stage.role} compact />
            </div>
            <h2
              id="stage-briefing-title"
              className="text-base sm:text-lg font-bold text-[#e6edf3] leading-snug"
            >
              {stage.title}
            </h2>
          </div>

          <button
            type="button"
            onClick={onStartDirect}
            aria-label="解説を閉じて挑戦する"
            className="rounded-md p-1 text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3] shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* スクロール可能な本文 */}
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5 space-y-4">
          {/* 現場ストーリー */}
          <section className="space-y-1.5">
            <h3 className="text-xs font-semibold text-[#8b949e]">ミッション状況</h3>
            <p className="whitespace-pre-line text-xs sm:text-sm leading-relaxed text-[#e6edf3]">
              <RichInlineText text={stage.story} />
            </p>
          </section>

          {/* なぜ現場で重要か（開発全体視点） */}
          <section className="rounded-lg border border-[#30363d] bg-[#0d1117] p-3.5 space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-[#e3b341]">
              <Lightbulb className="h-3.5 w-3.5 shrink-0" />
              <span>なぜ現場で重要？</span>
            </div>
            <p className="text-xs leading-relaxed text-[#c9d1d9]">{briefing.whyItMatters}</p>
            <ul className="space-y-1 pt-1 text-xs text-[#c9d1d9]">
              {briefing.keyPoints.map((pt, i) => (
                <li key={i} className="flex items-start gap-2 leading-relaxed">
                  <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#58a6ff]" />
                  <span>
                    <RichInlineText text={pt} />
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {/* 最初の画面と学ぶコマンド */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-md border border-[#21262d] bg-[#0d1117]/70 px-3 py-2.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8b949e]">
                <Compass className="h-3.5 w-3.5 text-[#58a6ff]" />
                最初に開く画面
              </div>
              <p className="text-xs text-[#e6edf3]">{briefing.recommendedTabLabel}</p>
            </div>
            <div className="rounded-md border border-[#21262d] bg-[#0d1117]/70 px-3 py-2.5 space-y-1">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-[#8b949e]">
                <Terminal className="h-3.5 w-3.5 text-[#3fb950]" />
                主なスキル・コマンド
              </div>
              <div className="flex flex-wrap gap-1">
                {stage.commandsLearned.map((cmd) => (
                  <code
                    key={cmd}
                    className="rounded border border-[#30363d] bg-[#161b22] px-1.5 py-0.5 font-mono text-[10px] text-[#79c0ff]"
                  >
                    {cmd}
                  </code>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* フッターアクション */}
        <div className="flex flex-col-reverse gap-2 border-t border-[#30363d] bg-[#0d1117] px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <button
            id="briefing-start-direct-btn"
            type="button"
            onClick={onStartDirect}
            className="inline-flex items-center justify-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3.5 py-2 text-xs font-semibold text-[#e6edf3] hover:bg-[#30363d] active:scale-[0.98] transition-all"
          >
            <Play className="h-3.5 w-3.5" />
            <span>説明を閉じて挑戦する</span>
          </button>

          <button
            id="briefing-start-tutorial-btn"
            type="button"
            onClick={onStartWithTutorial}
            className="inline-flex items-center justify-center gap-1.5 rounded-md bg-[#238636] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2ea043] active:scale-[0.98] transition-all"
          >
            <span>スポットライト案内付きで始める</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
}
