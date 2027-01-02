import { useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Bug,
  CheckCircle2,
  Crown,
  Flame,
  FlaskConical,
  GitBranch,
  GitMerge,
  GitPullRequest,
  History,
  Lock,
  Rocket,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Trophy,
  Unlock,
  Zap,
} from 'lucide-react';
import {
  getAchievementStatuses,
  getRankInfo,
  getTotalStars,
  getTotalXp,
  isStageUnlocked,
  type AchievementStatus,
  type PlayerProgress,
} from '../game/progression.ts';
import { getStageById, STAGE_IDS_IN_ORDER, STAGES, WORLDS } from '../game/stages.ts';
import { RoleBadge } from './RoleBadge.tsx';

interface CampaignMapProps {
  progress: PlayerProgress;
  onSelectStage: (stageId: string) => void;
  onOpenSandbox: () => void;
  onToggleUnlockAll: () => void;
  onResetAllProgress: () => void;
  onOpenCommandGuide: () => void;
}

function AchievementIcon({ icon }: { icon: AchievementStatus['icon'] }) {
  switch (icon) {
    case 'seed':
      return <Sparkles className="h-4 w-4" />;
    case 'star':
      return <Star className="h-4 w-4" />;
    case 'book':
      return <BookOpen className="h-4 w-4" />;
    case 'branch':
      return <GitBranch className="h-4 w-4" />;
    case 'pr':
      return <GitPullRequest className="h-4 w-4" />;
    case 'shield':
      return <ShieldCheck className="h-4 w-4" />;
    case 'conflict':
      return <GitMerge className="h-4 w-4" />;
    case 'history':
      return <History className="h-4 w-4" />;
    case 'rocket':
      return <Rocket className="h-4 w-4" />;
    case 'bug':
      return <Bug className="h-4 w-4" />;
    case 'zap':
      return <Zap className="h-4 w-4" />;
    case 'crown':
      return <Crown className="h-4 w-4" />;
  }
}

/** 起動時に表示するワールド別キャンペーンマップ（World 1〜9 × 1-1〜9-4 全36ステージ・実績バッジ・自由解放トグル） */
export function CampaignMap({
  progress,
  onSelectStage,
  onOpenSandbox,
  onToggleUnlockAll,
  onResetAllProgress,
  onOpenCommandGuide,
}: CampaignMapProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [selectedWorldFilter, setSelectedWorldFilter] = useState<number | 'all'>('all');
  const [showAchievements, setShowAchievements] = useState(false);

  const totalXp = getTotalXp(progress);
  const totalStars = getTotalStars(progress);
  const maxStars = STAGES.length * 3;
  const clearedCount = Object.keys(progress.clearedStages).length;
  const rank = getRankInfo(totalXp);
  const achievements = getAchievementStatuses(progress);
  const unlockedAchievementCount = achievements.filter((a) => a.unlocked).length;

  const visibleWorlds =
    selectedWorldFilter === 'all'
      ? WORLDS
      : WORLDS.filter((w) => w.id === selectedWorldFilter);

  // 次に挑戦すべきおすすめステージを特定
  const nextRecommendedId =
    STAGE_IDS_IN_ORDER.find(
      (id) => !progress.clearedStages[id] && isStageUnlocked(STAGE_IDS_IN_ORDER, id, progress),
    ) ?? null;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:py-8">
      {/* ヒーロー & プレイヤーランクカード */}
      <section className="rounded-xl border border-[#30363d] bg-[#161b22] p-5 sm:p-6">
        <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="space-y-2.5 max-w-xl">
            <div className="flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#30363d] bg-[#0d1117] text-[#58a6ff]">
                <GitBranch className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-[#e6edf3]">
                  GitRole Quest
                </h1>
                <p className="text-xs text-[#8b949e]">
                  全{WORLDS.length}ワールド・{STAGES.length}ステージ（1-1〜9-4）で実践 Git と「開発者 ⇄ 管理者」を体得
                </p>
              </div>
            </div>
            <p className="text-xs sm:text-sm leading-relaxed text-[#c9d1d9]">
              基本コミット・
              <code className="mx-0.5 rounded bg-[#0d1117] px-1 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                .gitignore
              </code>
              ・PRレビュー＆セキュリティ検閲・複数競合解消から、
              <code className="mx-0.5 rounded bg-[#0d1117] px-1 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                git revert
              </code>
              ・
              <code className="mx-0.5 rounded bg-[#0d1117] px-1 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                git reflog
              </code>
              ・
              <code className="mx-0.5 rounded bg-[#0d1117] px-1 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                git rebase
              </code>
              ・
              <code className="mx-0.5 rounded bg-[#0d1117] px-1 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                git blame
              </code>
              まで、本物のDAG型Gitエンジンで段階的に攻略できます。
            </p>
          </div>

          {/* プレイヤーランク & XP メーター */}
          <div className="w-full lg:w-84 shrink-0 rounded-lg border border-[#30363d] bg-[#0d1117] p-4 space-y-3">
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

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8b949e]">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#3fb950]" />
                クリア: <strong className="text-[#e6edf3]">{clearedCount}</strong>/{STAGES.length}
              </span>
              <span className="inline-flex items-center gap-1">
                <Star className="h-3.5 w-3.5 fill-[#e3b341] text-[#e3b341]" />
                <strong className="text-[#e6edf3]">{totalStars}</strong>/{maxStars}
              </span>
              <span className="inline-flex items-center gap-1">
                <Trophy className="h-3.5 w-3.5 text-[#58a6ff]" />
                実績 <strong className="text-[#e6edf3]">{unlockedAchievementCount}</strong>/{achievements.length}
              </span>
            </div>
          </div>
        </div>

        {/* 操作バー（フリー演習サンドボックス・全ステージ解放トグル・実績コレクション・コマンド図鑑・リセット） */}
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-[#21262d] pt-4">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              id="open-sandbox-btn"
              type="button"
              onClick={onOpenSandbox}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#388bfd]/60 bg-[#1f6feb]/20 px-3 py-1.5 text-xs font-semibold text-[#79c0ff] hover:bg-[#1f6feb]/30 transition-colors"
            >
              <FlaskConical className="h-3.5 w-3.5" />
              <span>フリー演習サンドボックス</span>
            </button>

            <label
              htmlFor="unlock-all-toggle"
              className="inline-flex cursor-pointer items-center gap-2 text-xs text-[#c9d1d9] select-none"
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
                全ステージ解放
              </span>
            </label>

            <button
              id="toggle-achievements-btn"
              type="button"
              onClick={() => setShowAchievements((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                showAchievements
                  ? 'border-[#e3b341]/60 bg-[#d29922]/15 text-[#f2cc60]'
                  : 'border-[#30363d] bg-[#21262d] text-[#c9d1d9] hover:border-[#58a6ff]'
              }`}
            >
              <Trophy className="h-3.5 w-3.5 text-[#e3b341]" />
              <span>実績バッジ ({unlockedAchievementCount}/{achievements.length})</span>
            </button>

            <button
              id="open-guide-from-map-btn"
              type="button"
              onClick={onOpenCommandGuide}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1 text-xs font-medium text-[#79c0ff] hover:border-[#58a6ff] transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span>Gitコマンド図鑑</span>
            </button>
          </div>

          <div className="flex items-center gap-2">
            {confirmingReset ? (
              <div className="flex items-center gap-2 rounded-md border border-[#f85149]/50 bg-[#da3633]/15 px-2.5 py-1 text-xs">
                <span className="text-[#ffdcd7]">全データを初期化しますか？</span>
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
                リセット
              </button>
            )}
          </div>
        </div>

        {/* 実績バッジコレクション展開パネル */}
        {showAchievements && (
          <div className="mt-4 grid grid-cols-1 gap-2.5 border-t border-[#21262d] pt-4 sm:grid-cols-2 lg:grid-cols-4 animate-fade-slide-in">
            {achievements.map((ach) => (
              <div
                key={ach.id}
                className={`flex items-start gap-2.5 rounded-lg border p-3 ${
                  ach.unlocked
                    ? 'border-[#e3b341]/50 bg-[#d29922]/10'
                    : 'border-[#21262d] bg-[#0d1117]/70 opacity-60'
                }`}
              >
                <div
                  className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md border ${
                    ach.unlocked
                      ? 'border-[#e3b341]/50 bg-[#d29922]/20 text-[#f2cc60]'
                      : 'border-[#30363d] bg-[#161b22] text-[#6e7681]'
                  }`}
                >
                  <AchievementIcon icon={ach.icon} />
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[#e6edf3]">{ach.title}</div>
                  <div className="mt-0.5 text-[11px] leading-snug text-[#8b949e]">
                    {ach.description}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* ワールド絞り込みタブバー */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedWorldFilter('all')}
            className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
              selectedWorldFilter === 'all'
                ? 'border-[#58a6ff] bg-[#1f6feb]/20 text-[#79c0ff]'
                : 'border-[#30363d] bg-[#161b22] text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            すべて（{STAGES.length}）
          </button>
          {WORLDS.map((w) => {
            const wCleared = w.stageIds.filter((id) => Boolean(progress.clearedStages[id])).length;
            const isSelected = selectedWorldFilter === w.id;
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => setSelectedWorldFilter(w.id)}
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                  isSelected
                    ? 'border-[#58a6ff] bg-[#1f6feb]/20 text-[#79c0ff]'
                    : 'border-[#30363d] bg-[#161b22] text-[#8b949e] hover:text-[#e6edf3]'
                }`}
              >
                <span>World {w.id}</span>
                <span className="font-mono text-[10px] opacity-80">
                  {wCleared}/{w.stageIds.length}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[#8b949e]">
          ヒント未使用クリアで <span className="font-semibold text-[#e3b341]">★★★</span> 獲得
        </p>
      </div>

      {/* ワールド別ステージグリッド */}
      <div className="space-y-5">
        {visibleWorlds.map((world) => {
          const worldStages = world.stageIds
            .map((id) => getStageById(id))
            .filter((s): s is NonNullable<typeof s> => Boolean(s));
          const worldClearedCount = worldStages.filter((s) =>
            Boolean(progress.clearedStages[s.id]),
          ).length;
          const worldCompleted = worldClearedCount === worldStages.length;

          return (
            <section
              key={world.id}
              aria-label={world.title}
              className="rounded-xl border border-[#30363d] bg-[#161b22]/85 overflow-hidden"
            >
              {/* ワールドヘッダー */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#30363d] bg-[#161b22] px-4 py-3 sm:px-5">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm sm:text-base font-bold text-[#e6edf3]">{world.title}</h2>
                    <RoleBadge role={world.role} compact />
                    {worldCompleted && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#3fb950]/50 bg-[#238636]/20 px-2 py-0.2 text-[10px] font-bold text-[#56d364]">
                        <CheckCircle2 className="h-3 w-3" />
                        COMPLETE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-[#8b949e]">{world.subtitle}</p>
                </div>

                <div className="flex items-center gap-2.5 shrink-0">
                  <div className="w-20 h-1.5 overflow-hidden rounded-full bg-[#21262d]">
                    <div
                      className="h-full rounded-full bg-[#3fb950] transition-all"
                      style={{
                        width: `${Math.round((worldClearedCount / Math.max(1, worldStages.length)) * 100)}%`,
                      }}
                    />
                  </div>
                  <span className="font-mono text-xs text-[#c9d1d9]">
                    {worldClearedCount}/{worldStages.length}
                  </span>
                </div>
              </div>

              {/* サブステージ 4カラムグリッド（x-1〜x-4） */}
              <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                {worldStages.map((stage) => {
                  const unlocked = isStageUnlocked(STAGE_IDS_IN_ORDER, stage.id, progress);
                  const record = progress.clearedStages[stage.id];
                  const isCleared = Boolean(record);
                  const isNext = stage.id === nextRecommendedId;
                  const diffLabel =
                    stage.difficulty === 1
                      ? { text: '基礎', cls: 'text-[#56d364] border-[#3fb950]/30 bg-[#238636]/15' }
                      : stage.difficulty === 2
                        ? { text: '実践', cls: 'text-[#79c0ff] border-[#388bfd]/30 bg-[#1f6feb]/15' }
                        : { text: 'ボス', cls: 'text-[#f0883e] border-[#f0883e]/40 bg-[#f0883e]/15' };

                  return (
                    <article
                      key={stage.id}
                      className={`flex flex-col justify-between rounded-lg border p-4 transition-colors ${
                        !unlocked
                          ? 'border-[#21262d] bg-[#0d1117]/50 opacity-60'
                          : isCleared
                            ? 'border-[#238636]/50 bg-[#0d1117] hover:border-[#3fb950]/70'
                            : isNext
                              ? 'border-[#388bfd]/70 bg-[#0d1117] hover:border-[#58a6ff]'
                              : 'border-[#30363d] bg-[#0d1117] hover:border-[#58a6ff]/60'
                      }`}
                    >
                      <div className="space-y-2.5">
                        {/* ステージコード・難易度・XP */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-xs font-bold ${
                                isCleared
                                  ? 'border-[#3fb950]/50 bg-[#238636]/20 text-[#56d364]'
                                  : unlocked
                                    ? 'border-[#388bfd]/50 bg-[#1f6feb]/20 text-[#79c0ff]'
                                    : 'border-[#30363d] bg-[#161b22] text-[#6e7681]'
                              }`}
                            >
                              {isCleared ? (
                                <CheckCircle2 className="h-3 w-3" />
                              ) : !unlocked ? (
                                <Lock className="h-3 w-3" />
                              ) : stage.isBoss ? (
                                <Flame className="h-3 w-3 text-[#f0883e]" />
                              ) : null}
                              <span>STAGE {stage.code}</span>
                            </span>
                            <span className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${diffLabel.cls}`}>
                              {diffLabel.text}
                            </span>
                          </div>

                          <span className="font-mono text-[11px] font-semibold text-[#58a6ff]">
                            +{stage.xpReward} XP
                          </span>
                        </div>

                        {/* タイトル＆説明 */}
                        <div>
                          <h3 className="text-sm font-bold text-[#e6edf3] leading-snug">
                            {stage.title}
                          </h3>
                          <p className="mt-1 text-xs leading-relaxed text-[#8b949e]">
                            {stage.subtitle}
                          </p>
                        </div>

                        {/* 学べるコマンドチップ */}
                        <div className="flex flex-wrap items-center gap-1">
                          <Terminal className="h-3 w-3 text-[#6e7681] shrink-0" />
                          {stage.commandsLearned.map((cmd) => (
                            <code
                              key={cmd}
                              className="rounded border border-[#21262d] bg-[#161b22] px-1.5 py-0.5 font-mono text-[10px] text-[#c9d1d9]"
                            >
                              {cmd}
                            </code>
                          ))}
                        </div>
                      </div>

                      {/* カード下部: ★評価 & 挑戦ボタン */}
                      <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#21262d] pt-3">
                        <div
                          className="flex items-center gap-0.5"
                          aria-label={isCleared ? `獲得評価 ${record.stars}つ星` : '未クリア'}
                        >
                          {[1, 2, 3].map((starNum) => (
                            <Star
                              key={starNum}
                              className={`h-3.5 w-3.5 ${
                                record && record.stars >= starNum
                                  ? 'fill-[#e3b341] text-[#e3b341]'
                                  : 'text-[#30363d]'
                              }`}
                            />
                          ))}
                        </div>

                        <button
                          id={`play-stage-${stage.id}-btn`}
                          type="button"
                          disabled={!unlocked}
                          onClick={() => onSelectStage(stage.id)}
                          className={`inline-flex items-center gap-1 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                            !unlocked
                              ? 'border border-[#30363d] bg-[#21262d] text-[#6e7681] cursor-not-allowed'
                              : isCleared
                                ? 'border border-[#30363d] bg-[#21262d] text-[#e6edf3] hover:bg-[#30363d]'
                                : 'bg-[#238636] text-white hover:bg-[#2ea043]'
                          }`}
                        >
                          <span>{!unlocked ? 'ロック中' : isCleared ? '再挑戦' : '挑戦する'}</span>
                          {unlocked && <ArrowRight className="h-3 w-3" />}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
