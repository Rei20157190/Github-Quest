import { useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Award,
  BookOpen,
  Bug,
  CheckCircle2,
  Crown,
  Download,
  Flame,
  FlaskConical,
  GitBranch,
  GitMerge,
  GitPullRequest,
  History,
  Lock,
  Play,
  Rocket,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Terminal,
  Trophy,
  Unlock,
  Upload,
  X,
  Zap,
} from 'lucide-react';
import {
  exportProgressJson,
  getAchievementStatuses,
  getRankInfo,
  getTotalStars,
  getTotalXp,
  isStageUnlocked,
  type AchievementStatus,
  type PlayerProgress,
} from '../game/progression.ts';
import { ROLE_META, type PlayerRole } from '../game/roles.ts';
import { getStageById, STAGE_IDS_IN_ORDER, STAGES, WORLDS } from '../game/stages.ts';
import { RoleBadge } from './RoleBadge.tsx';

interface CampaignMapProps {
  progress: PlayerProgress;
  onSelectStage: (stageId: string) => void;
  onOpenSandbox: () => void;
  onToggleUnlockAll: () => void;
  onResetAllProgress: () => void;
  onImportProgress: (rawJson: string) => void;
  onOpenCommandGuide: () => void;
}

const ROLE_FILTERS: Array<{ id: PlayerRole | 'all'; label: string }> = [
  { id: 'all', label: '全ロール' },
  { id: 'solo', label: ROLE_META.solo.shortLabel },
  { id: 'developer', label: ROLE_META.developer.shortLabel },
  { id: 'maintainer', label: ROLE_META.maintainer.shortLabel },
  { id: 'collaborator', label: ROLE_META.collaborator.shortLabel },
];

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

/** 起動時に表示するワールド別キャンペーンマップ（World 1〜9 × 1-1〜9-4 全36ステージ・検索/ロール絞込・クイック再開・進捗JSONバックアップ） */
export function CampaignMap({
  progress,
  onSelectStage,
  onOpenSandbox,
  onToggleUnlockAll,
  onResetAllProgress,
  onImportProgress,
  onOpenCommandGuide,
}: CampaignMapProps) {
  const [confirmingReset, setConfirmingReset] = useState(false);
  const [selectedWorldFilter, setSelectedWorldFilter] = useState<number | 'all'>('all');
  const [selectedRoleFilter, setSelectedRoleFilter] = useState<PlayerRole | 'all'>('all');
  const [stageSearch, setStageSearch] = useState('');
  const [showAchievements, setShowAchievements] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const totalXp = getTotalXp(progress);
  const totalStars = getTotalStars(progress);
  const maxStars = STAGES.length * 3;
  const clearedCount = Object.keys(progress.clearedStages).length;
  const rank = getRankInfo(totalXp);
  const achievements = getAchievementStatuses(progress);
  const unlockedAchievementCount = achievements.filter((a) => a.unlocked).length;

  // 次に挑戦すべきおすすめステージを特定
  const nextRecommendedId =
    STAGE_IDS_IN_ORDER.find(
      (id) => !progress.clearedStages[id] && isStageUnlocked(STAGE_IDS_IN_ORDER, id, progress),
    ) ?? null;
  const nextRecommendedStage = nextRecommendedId ? getStageById(nextRecommendedId) ?? null : null;

  const trimmedSearch = stageSearch.trim().toLowerCase();
  const isFiltering =
    selectedWorldFilter !== 'all' || selectedRoleFilter !== 'all' || trimmedSearch.length > 0;

  const filteredWorldGroups = useMemo(() => {
    const baseWorlds =
      selectedWorldFilter === 'all'
        ? WORLDS
        : WORLDS.filter((w) => w.id === selectedWorldFilter);

    return baseWorlds
      .map((world) => {
        const allStages = world.stageIds
          .map((id) => getStageById(id))
          .filter((s): s is NonNullable<typeof s> => Boolean(s));

        const matchedStages = allStages.filter((stage) => {
          if (selectedRoleFilter !== 'all' && stage.role !== selectedRoleFilter) {
            return false;
          }
          if (!trimmedSearch) return true;
          const haystack = [
            stage.code,
            stage.title,
            stage.subtitle,
            world.title,
            ROLE_META[stage.role].label,
            ...stage.commandsLearned,
          ]
            .join(' ')
            .toLowerCase();
          return haystack.includes(trimmedSearch);
        });

        return {
          world,
          allStages,
          matchedStages,
        };
      })
      .filter((group) => group.matchedStages.length > 0);
  }, [selectedWorldFilter, selectedRoleFilter, trimmedSearch]);

  const totalMatchedStages = filteredWorldGroups.reduce(
    (sum, g) => sum + g.matchedStages.length,
    0,
  );

  const handleExportProgress = () => {
    const json = exportProgressJson(progress);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gitrole-quest-progress.json';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file
      .text()
      .then((text) => {
        onImportProgress(text);
      })
      .catch(() => {
        onImportProgress('');
      })
      .finally(() => {
        e.target.value = '';
      });
  };

  const clearAllFilters = () => {
    setSelectedWorldFilter('all');
    setSelectedRoleFilter('all');
    setStageSearch('');
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:py-8">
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
                git rebase
              </code>
              ・
              <code className="mx-0.5 rounded bg-[#0d1117] px-1 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                git bisect
              </code>
              ・
              <code className="mx-0.5 rounded bg-[#0d1117] px-1 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                --force-with-lease
              </code>
              ・
              <code className="mx-0.5 rounded bg-[#0d1117] px-1 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                git reflog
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

        {/* 操作バー（サンドボックス・全解放・実績・コマンド図鑑・進捗バックアップ・リセット） */}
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

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              id="export-progress-btn"
              type="button"
              onClick={handleExportProgress}
              title="現在のクリア進捗を JSON ファイルとして保存します"
              className="inline-flex items-center gap-1 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1 text-xs text-[#c9d1d9] hover:border-[#58a6ff] hover:text-[#e6edf3] transition-colors"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">バックアップ</span>
            </button>
            <button
              id="import-progress-btn"
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="保存済み JSON ファイルから進捗を復元します"
              className="inline-flex items-center gap-1 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1 text-xs text-[#c9d1d9] hover:border-[#58a6ff] hover:text-[#e6edf3] transition-colors"
            >
              <Upload className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">復元</span>
            </button>
            <input
              ref={fileInputRef}
              id="import-progress-input"
              type="file"
              accept="application/json,.json"
              onChange={handleFileChange}
              className="hidden"
            />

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
                className="inline-flex items-center gap-1 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1 text-xs text-[#8b949e] hover:border-[#f85149]/50 hover:text-[#ff7b72] transition-colors"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>リセット</span>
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

      {/* クイック再開カード（次のおすすめミッション or 全36ステージ完全制覇バナー） */}
      {nextRecommendedStage ? (
        <section
          id="quick-resume-card"
          aria-label="次のおすすめステージ"
          className="flex flex-col gap-3 rounded-xl border border-[#388bfd]/45 bg-[#161b22] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between sm:px-5"
        >
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full border border-[#3fb950]/50 bg-[#238636]/20 px-2 py-0.2 font-mono text-[10px] font-bold text-[#56d364]">
                <Play className="h-2.5 w-2.5 fill-current" />
                {clearedCount === 0 ? 'START HERE' : 'NEXT MISSION'}
              </span>
              <span className="font-mono text-xs font-bold text-[#79c0ff]">
                STAGE {nextRecommendedStage.code}
              </span>
              <RoleBadge role={nextRecommendedStage.role} compact />
              <span className="font-mono text-[11px] font-semibold text-[#58a6ff]">
                +{nextRecommendedStage.xpReward} XP
              </span>
            </div>
            <div className="flex flex-wrap items-baseline gap-2">
              <h2 className="text-sm font-bold text-[#e6edf3]">{nextRecommendedStage.title}</h2>
              <span className="text-xs text-[#8b949e]">{nextRecommendedStage.subtitle}</span>
            </div>
          </div>

          <button
            id="quick-resume-btn"
            type="button"
            onClick={() => onSelectStage(nextRecommendedStage.id)}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-md bg-[#238636] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2ea043] transition-colors"
          >
            <span>
              {clearedCount === 0
                ? `STAGE ${nextRecommendedStage.code} から始める`
                : `STAGE ${nextRecommendedStage.code} を再開`}
            </span>
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </section>
      ) : (
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e3b341]/50 bg-[#d29922]/10 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <Crown className="h-5 w-5 text-[#f2cc60] shrink-0" />
            <div>
              <div className="text-sm font-bold text-[#f2cc60]">
                全{STAGES.length}ステージ制覇おめでとうございます！
              </div>
              <div className="text-xs text-[#c9d1d9]">
                ヒントなし ★★★ コンプリート（{totalStars}/{maxStars}）や、サンドボックスの演習プリセットにも挑戦できます。
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenSandbox}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#e3b341]/60 bg-[#d29922]/20 px-3 py-1.5 text-xs font-semibold text-[#f2cc60] hover:bg-[#d29922]/30 transition-colors"
          >
            <FlaskConical className="h-3.5 w-3.5" />
            サンドボックスへ
          </button>
        </section>
      )}

      {/* ステージ検索・ロール別・ワールド別絞り込みバー */}
      <div className="rounded-xl border border-[#30363d] bg-[#161b22]/85 p-3.5 space-y-3">
        <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
          {/* キーワード検索入力 */}
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b949e]" />
            <input
              id="map-stage-search-input"
              type="text"
              value={stageSearch}
              onChange={(e) => setStageSearch(e.target.value)}
              placeholder="ステージ・コマンド検索（例: bisect, rebase, SQL, 8-4, .gitignore）"
              className="w-full rounded-md border border-[#30363d] bg-[#0d1117] py-1.5 pl-8 pr-8 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
            />
            {stageSearch && (
              <button
                type="button"
                onClick={() => setStageSearch('')}
                aria-label="ステージ検索をクリア"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#8b949e] hover:text-[#e6edf3]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* ロール絞り込みピル */}
          <div className="flex flex-wrap items-center gap-1.5">
            {ROLE_FILTERS.map((rf) => {
              const active = selectedRoleFilter === rf.id;
              return (
                <button
                  key={rf.id}
                  id={`role-filter-${rf.id}`}
                  type="button"
                  onClick={() => setSelectedRoleFilter(rf.id)}
                  className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                    active
                      ? 'border-[#3fb950]/70 bg-[#238636]/20 text-[#56d364]'
                      : 'border-[#30363d] bg-[#0d1117] text-[#8b949e] hover:text-[#e6edf3]'
                  }`}
                >
                  {rf.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* ワールド絞り込みタブバー */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#21262d] pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedWorldFilter('all')}
              className={`rounded-full border px-3 py-1 text-xs font-semibold transition-colors ${
                selectedWorldFilter === 'all'
                  ? 'border-[#58a6ff] bg-[#1f6feb]/20 text-[#79c0ff]'
                  : 'border-[#30363d] bg-[#0d1117] text-[#8b949e] hover:text-[#e6edf3]'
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
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                    isSelected
                      ? 'border-[#58a6ff] bg-[#1f6feb]/20 text-[#79c0ff]'
                      : 'border-[#30363d] bg-[#0d1117] text-[#8b949e] hover:text-[#e6edf3]'
                  }`}
                >
                  <span>W{w.id}</span>
                  <span className="font-mono text-[10px] opacity-80">
                    {wCleared}/{w.stageIds.length}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2 text-xs text-[#8b949e]">
            {isFiltering ? (
              <>
                <span>
                  該当: <strong className="text-[#58a6ff]">{totalMatchedStages}</strong>/{STAGES.length}
                </span>
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="text-[#79c0ff] hover:underline"
                >
                  クリア
                </button>
              </>
            ) : (
              <span>
                ヒント未使用クリアで <span className="font-semibold text-[#e3b341]">★★★</span> 獲得
              </span>
            )}
          </div>
        </div>
      </div>

      {/* ワールド別ステージグリッド */}
      {filteredWorldGroups.length === 0 ? (
        <div className="rounded-xl border border-[#30363d] bg-[#161b22] px-6 py-12 text-center space-y-3">
          <p className="text-sm font-semibold text-[#e6edf3]">
            条件に一致するステージが見つかりませんでした
          </p>
          <p className="text-xs text-[#8b949e]">
            検索キーワードやロール・ワールドの絞り込みを変更してみてください。
          </p>
          <button
            type="button"
            onClick={clearAllFilters}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3.5 py-1.5 text-xs font-semibold text-[#e6edf3] hover:bg-[#30363d] transition-colors"
          >
            フィルタをすべてクリア
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {filteredWorldGroups.map(({ world, allStages, matchedStages }) => {
            const worldClearedCount = allStages.filter((s) =>
              Boolean(progress.clearedStages[s.id]),
            ).length;
            const worldCompleted = worldClearedCount === allStages.length;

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
                          width: `${Math.round((worldClearedCount / Math.max(1, allStages.length)) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="font-mono text-xs text-[#c9d1d9]">
                      {worldClearedCount}/{allStages.length}
                    </span>
                  </div>
                </div>

                {/* サブステージ 4カラムグリッド（x-1〜x-4） */}
                <div className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4">
                  {matchedStages.map((stage) => {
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
                              <span
                                className={`rounded border px-1.5 py-0.2 text-[10px] font-semibold ${diffLabel.cls}`}
                              >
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
      )}
    </div>
  );
}
