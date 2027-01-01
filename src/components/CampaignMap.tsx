import { useState } from 'react';
import {
  ArrowRight,
  Award,
  CheckCircle2,
  GitBranch,
  Lock,
  RotateCcw,
  Star,
  Terminal,
  Unlock,
} from 'lucide-react';
import {
  getRankInfo,
  getTotalStars,
  getTotalXp,
  isStageUnlocked,
  type PlayerProgress,
} from '../game/progression.ts';
import { STAGE_IDS_IN_ORDER, STAGES } from '../game/stages.ts';
import { RoleBadge } from './RoleBadge.tsx';

interface CampaignMapProps {
  progress: PlayerProgress;
  onSelectStage: (stageId: string) => void;
  onToggleUnlockAll: () => void;
  onResetAllProgress: () => void;
}

/** 起動時に表示するキャンペーンマップ（ステージ選択・ランク/XP・全ステージ解放トグル） */
export function CampaignMap({
  progress,
  onSelectStage,
  onToggleUnlockAll,
  onResetAllProgress,
}: CampaignMapProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);

  const totalXp = getTotalXp(progress);
  const totalStars = getTotalStars(progress);
  const maxStars = STAGES.length * 3;
  const clearedCount = Object.keys(progress.clearedStages).length;
  const rank = getRankInfo(totalXp);

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:py-8">
      {/* ヒーロー & プレイヤーランクカード */}
      <section className="rounded-xl border border-[#30363d] bg-[#161b22] p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2 max-w-xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#30363d] bg-[#0d1117] text-[#58a6ff]">
                <GitBranch className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#e6edf3]">
                  GitRole Quest
                </h1>
                <p className="text-xs text-[#8b949e]">
                  実際の Git 操作と「開発者 ⇄ 管理者」の役割切り替えを体得するキャンペーン
                </p>
              </div>
            </div>
            <p className="text-xs sm:text-sm leading-relaxed text-[#c9d1d9]">
              ブラウザ内で完結する本物のDAG型GitエンジンとGitHub風画面を使って、基本コミットからPRレビュー差し戻し、セキュリティ検閲、コンフリクト解消まで全5ステージを攻略しましょう。
            </p>
          </div>

          {/* プレイヤーランク & XP メーター */}
          <div className="w-full lg:w-80 shrink-0 rounded-lg border border-[#30363d] bg-[#0d1117] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Award className="h-5 w-5 text-[#e3b341]" />
                <div>
                  <div className="text-xs text-[#8b949e]">現在のランク</div>
                  <div className="text-sm font-bold text-[#e6edf3]">
                    Lv.{rank.level} {rank.title}
                  </div>
                </div>
              </div>
              <div className="text-right font-mono">
                <div className="text-sm font-bold text-[#58a6ff]">{totalXp} XP</div>
                <div className="text-[11px] text-[#8b949e]">
                  {rank.nextLevelXp !== null ? `次まで ${rank.nextLevelXp - totalXp} XP` : 'MAX RANK'}
                </div>
              </div>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-[#21262d]">
              <div
                className="h-full rounded-full bg-[#3fb950] transition-all duration-300"
                style={{ width: `${rank.progressPercent}%` }}
              />
            </div>

            <div className="flex items-center justify-between text-xs text-[#8b949e]">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#3fb950]" />
                クリア: <strong className="text-[#e6edf3]">{clearedCount}</strong> / {STAGES.length}
              </span>
              <span className="inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-[#e3b341] text-[#e3b341]" />
                獲得★: <strong className="text-[#e6edf3]">{totalStars}</strong> / {maxStars}
              </span>
            </div>
          </div>
        </div>

        {/* 操作バー（全ステージ解放トグル & セーブデータ初期化） */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#21262d] pt-4">
          <label
            htmlFor="unlock-all-toggle"
            className="inline-flex cursor-pointer items-center gap-2.5 text-xs text-[#c9d1d9] select-none"
          >
            <button
              id="unlock-all-toggle"
              type="button"
              role="switch"
              aria-checked={progress.unlockAll}
              onClick={onToggleUnlockAll}
              className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors ${
                progress.unlockAll
                  ? 'border-[#3fb950] bg-[#238636]'
                  : 'border-[#30363d] bg-[#21262d]'
              }`}
            >
              <span
                className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${
                  progress.unlockAll ? 'translate-x-4' : 'translate-x-0.5'
                }`}
              />
            </button>
            <span className="inline-flex items-center gap-1.5 font-medium">
              {progress.unlockAll ? (
                <Unlock className="h-3.5 w-3.5 text-[#3fb950]" />
              ) : (
                <Lock className="h-3.5 w-3.5 text-[#8b949e]" />
              )}
              全ステージ解放（デバッグ・自由練習モード）
            </span>
          </label>

          <div className="flex items-center gap-2">
            {confirmingReset ? (
              <div className="flex items-center gap-2 rounded-md border border-[#f85149]/50 bg-[#da3633]/15 px-2.5 py-1 text-xs">
                <span className="text-[#ffdcd7]">進捗と保存データを初期化しますか？</span>
                <button
                  type="button"
                  onClick={() => {
                    onResetAllProgress();
                    setConfirmingReset(false);
                  }}
                  className="rounded bg-[#da3633] px-2 py-0.5 font-semibold text-white hover:bg-[#f85149]"
                >
                  初期化する
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmingReset(false)}
                  className="rounded border border-[#30363d] bg-[#21262d] px-2 py-0.5 text-[#c9d1d9]"
                >
                  やめる
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmingReset(true)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1 text-xs text-[#8b949e] hover:border-[#f85149]/50 hover:text-[#ff7b72] transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                進捗をリセット
              </button>
            )}
          </div>
        </div>
      </section>

      {/* キャンペーンステージ一覧 */}
      <section aria-label="ステージ一覧" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#e6edf3]">
            キャンペーンマップ（全 {STAGES.length} ステージ）
          </h2>
          <p className="text-xs text-[#8b949e]">
            ヒントを使わずにクリアすると <span className="text-[#e3b341] font-semibold">★★★</span> を獲得できます
          </p>
        </div>

        <div className="space-y-3">
          {STAGES.map((stage, idx) => {
            const unlocked = isStageUnlocked(STAGE_IDS_IN_ORDER, stage.id, progress);
            const record = progress.clearedStages[stage.id];
            const isCleared = Boolean(record);
            const isNextRecommended =
              unlocked && !isCleared && (idx === 0 || Boolean(progress.clearedStages[STAGES[idx - 1].id]));

            return (
              <article
                key={stage.id}
                className={`rounded-xl border transition-colors ${
                  !unlocked
                    ? 'border-[#21262d] bg-[#161b22]/50 opacity-65'
                    : isCleared
                      ? 'border-[#238636]/50 bg-[#161b22] hover:border-[#3fb950]/70'
                      : isNextRecommended
                        ? 'border-[#388bfd]/60 bg-[#161b22] hover:border-[#58a6ff]'
                        : 'border-[#30363d] bg-[#161b22] hover:border-[#58a6ff]/60'
                }`}
              >
                <div className="flex flex-col gap-4 p-4 sm:p-5 md:flex-row md:items-center md:justify-between">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {/* ステージ番号サークル */}
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border font-mono text-sm font-bold ${
                        isCleared
                          ? 'border-[#3fb950]/50 bg-[#238636]/20 text-[#56d364]'
                          : unlocked
                            ? 'border-[#388bfd]/50 bg-[#1f6feb]/20 text-[#79c0ff]'
                            : 'border-[#30363d] bg-[#0d1117] text-[#6e7681]'
                      }`}
                    >
                      {isCleared ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : unlocked ? (
                        `0${stage.number}`
                      ) : (
                        <Lock className="h-4 w-4" />
                      )}
                    </div>

                    <div className="min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-semibold text-[#8b949e]">
                          STAGE {stage.number}
                        </span>
                        <RoleBadge role={stage.role} compact />
                        <span className="rounded border border-[#30363d] bg-[#0d1117] px-1.5 py-0.2 font-mono text-[11px] text-[#58a6ff]">
                          +{stage.xpReward} XP
                        </span>
                        {isNextRecommended && (
                          <span className="rounded-full bg-[#1f6feb]/20 border border-[#388bfd]/40 px-2 py-0.2 text-[10px] font-semibold text-[#79c0ff]">
                            次の挑戦
                          </span>
                        )}
                      </div>

                      <h3 className="text-base font-bold text-[#e6edf3]">{stage.title}</h3>
                      <p className="text-xs leading-relaxed text-[#8b949e]">{stage.subtitle}</p>

                      {/* 学べるコマンドチップ */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        <Terminal className="h-3 w-3 text-[#6e7681]" />
                        {stage.commandsLearned.map((cmd) => (
                          <code
                            key={cmd}
                            className="rounded border border-[#30363d] bg-[#0d1117] px-2 py-0.5 font-mono text-[11px] text-[#c9d1d9]"
                          >
                            {cmd}
                          </code>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* 右側: ★評価 & 挑戦ボタン */}
                  <div className="flex shrink-0 items-center justify-between gap-4 border-t border-[#21262d] pt-3 md:flex-col md:items-end md:border-t-0 md:pt-0">
                    <div
                      className="flex items-center gap-0.5"
                      aria-label={isCleared ? `獲得評価 ${record.stars}つ星` : '未クリア'}
                    >
                      {[1, 2, 3].map((starNum) => {
                        const filled = Boolean(record && record.stars >= starNum);
                        return (
                          <Star
                            key={starNum}
                            className={`h-4 w-4 ${
                              filled
                                ? 'fill-[#e3b341] text-[#e3b341]'
                                : 'text-[#30363d]'
                            }`}
                          />
                        );
                      })}
                    </div>

                    <button
                      id={`play-stage-${stage.number}-btn`}
                      type="button"
                      disabled={!unlocked}
                      onClick={() => onSelectStage(stage.id)}
                      className={`inline-flex items-center gap-1.5 rounded-md px-4 py-2 text-xs font-semibold transition-colors ${
                        !unlocked
                          ? 'border border-[#30363d] bg-[#21262d] text-[#6e7681] cursor-not-allowed'
                          : isCleared
                            ? 'border border-[#30363d] bg-[#21262d] text-[#e6edf3] hover:bg-[#30363d]'
                            : 'bg-[#238636] text-white hover:bg-[#2ea043]'
                      }`}
                    >
                      <span>{!unlocked ? '前ステージクリアで解放' : isCleared ? '再挑戦する' : 'ステージに挑戦'}</span>
                      {unlocked && <ArrowRight className="h-3.5 w-3.5" />}
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
