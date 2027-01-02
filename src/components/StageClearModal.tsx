import { useEffect } from 'react';
import { ArrowRight, Award, Map, Star, Terminal, Trophy, X } from 'lucide-react';
import type { AchievementStatus, RankInfo } from '../game/progression.ts';
import type { StageDefinition } from '../game/stages.ts';
import { RichInlineText } from './RichInlineText.tsx';

interface StageClearModalProps {
  stage: StageDefinition;
  nextStageCode?: string;
  stars: 1 | 2 | 3;
  xpGainedNow: number;
  commandsCount: number;
  totalXp: number;
  rank: RankInfo;
  newlyUnlockedAchievements: AchievementStatus[];
  hasNextStage: boolean;
  onNextStage: () => void;
  onBackToMap: () => void;
  onClose: () => void;
}

/** ステージクリア時のリザルトモーダル（★評価・獲得XP・コマンド数・新規実績解除表示） */
export function StageClearModal({
  stage,
  nextStageCode,
  stars,
  xpGainedNow,
  commandsCount,
  totalXp,
  rank,
  newlyUnlockedAchievements,
  hasNextStage,
  onNextStage,
  onBackToMap,
  onClose,
}: StageClearModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="stage-clear-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-[2px]"
    >
      <div className="relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl border border-[#3fb950]/50 bg-[#161b22] p-6 shadow-2xl animate-modal-pop">
        <button
          type="button"
          onClick={onClose}
          aria-label="閉じる"
          className="absolute right-3.5 top-3.5 rounded-md p-1 text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="text-center space-y-3">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[#3fb950]/50 bg-[#238636]/20 text-[#3fb950]">
            <Trophy className="h-6 w-6" />
          </div>

          <div>
            <div className="font-mono text-xs font-bold text-[#3fb950]">
              STAGE {stage.code} CLEAR!
            </div>
            <h2 id="stage-clear-title" className="mt-0.5 text-xl font-bold text-[#e6edf3]">
              {stage.title}
            </h2>
          </div>

          {/* ★評価表示 */}
          <div className="flex items-center justify-center gap-2 py-1">
            {[1, 2, 3].map((num) => {
              const popCls =
                num === 1
                  ? 'animate-star-pop-1'
                  : num === 2
                    ? 'animate-star-pop-2'
                    : 'animate-star-pop-3';
              return (
                <Star
                  key={num}
                  className={`h-8 w-8 ${popCls} ${
                    stars >= num ? 'fill-[#e3b341] text-[#e3b341]' : 'text-[#30363d]'
                  }`}
                />
              );
            })}
          </div>
          <p className="text-xs text-[#8b949e]">
            {stars === 3
              ? 'パーフェクト！ヒントなしでクリアしました！'
              : 'クリア達成！次はヒントなしで ★★★ を目指してみましょう。'}
          </p>

          {/* XP・ランク・実行コマンド数カード */}
          <div className="rounded-lg border border-[#30363d] bg-[#0d1117] p-3.5 text-left space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#8b949e]">
                <Award className="h-4 w-4 text-[#e3b341]" />
                ランク
              </span>
              <span className="font-bold text-[#e6edf3]">
                Lv.{rank.level} {rank.title}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#8b949e]">獲得 XP</span>
              <span className="font-mono font-bold text-[#58a6ff]">
                {xpGainedNow > 0 ? `+${xpGainedNow} XP` : '獲得済み'}（累計 {totalXp} XP）
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#8b949e]">
                <Terminal className="h-3.5 w-3.5 text-[#3fb950]" />
                実行コマンド数
              </span>
              <span className="font-mono text-[#e6edf3]">{commandsCount} 回</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#21262d]">
              <div
                className="h-full rounded-full bg-[#3fb950] transition-all duration-300"
                style={{ width: `${rank.progressPercent}%` }}
              />
            </div>
          </div>

          {/* 新規実績解除バナー */}
          {newlyUnlockedAchievements.length > 0 && (
            <div className="rounded-lg border border-[#e3b341]/50 bg-[#d29922]/15 p-3 text-left space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-bold text-[#f2cc60]">
                <Trophy className="h-3.5 w-3.5" />
                実績バッジを解除しました！
              </div>
              {newlyUnlockedAchievements.map((a) => (
                <div key={a.id} className="text-xs text-[#e6edf3]">
                  <strong>{a.title}</strong> — <span className="text-[#c9d1d9]">{a.description}</span>
                </div>
              ))}
            </div>
          )}

          {/* 学びの振り返り */}
          <p className="rounded-lg border border-[#21262d] bg-[#0d1117]/60 p-3 text-left text-xs leading-relaxed text-[#c9d1d9]">
            <RichInlineText text={stage.clearSummary} />
          </p>

          {/* アクションボタン */}
          <div className="flex flex-col gap-2 pt-2 sm:flex-row">
            <button
              type="button"
              onClick={onBackToMap}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-4 py-2 text-xs font-semibold text-[#e6edf3] hover:bg-[#30363d] transition-colors"
            >
              <Map className="h-3.5 w-3.5" />
              マップへ戻る
            </button>
            {hasNextStage && (
              <button
                id="next-stage-btn"
                type="button"
                onClick={onNextStage}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[#238636] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2ea043] transition-colors"
              >
                <span>{nextStageCode ? `STAGE ${nextStageCode} へ` : '次のステージへ'}</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
