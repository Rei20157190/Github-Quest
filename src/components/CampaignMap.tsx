import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Bug,
  Check,
  ChevronRight,
  Crown,
  Download,
  FlaskConical,
  GitBranch,
  GitMerge,
  GitPullRequest,
  History,
  Lock,
  Rocket,
  RotateCcw,
  Search,
  ShieldCheck,
  Sparkles,
  Star,
  Trophy,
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

/** ワールドごとのブランチ風スラッグとサイドバー用短縮見出し */
const WORLD_META: Record<number, { branch: string; shortTitle: string }> = {
  1: { branch: 'ch-01/basics', shortTitle: '基礎と履歴管理' },
  2: { branch: 'ch-02/branching', shortTitle: 'ブランチ戦略' },
  3: { branch: 'ch-03/pull-requests', shortTitle: '開発者・PR往復' },
  4: { branch: 'ch-04/code-review', shortTitle: '管理者レビュー' },
  5: { branch: 'ch-05/collaboration', shortTitle: '競合解消と出荷' },
  6: { branch: 'ch-06/recovery', shortTitle: '履歴修復と救出' },
  7: { branch: 'ch-07/team-strategy', shortTitle: '上級チーム戦略' },
  8: { branch: 'ch-08/bisect-control', shortTitle: 'バグ探索と制御' },
  9: { branch: 'ch-09/enterprise', shortTitle: 'チーム運用総合' },
  10: { branch: 'ch-10/issues-workflow', shortTitle: 'Issue駆動・運用' },
  11: { branch: 'ch-11/incident-ops', shortTitle: '障害・ミス復旧' },
};

const ROLE_DOT_COLOR: Record<PlayerRole, string> = {
  solo: 'bg-[#3fb950]',
  developer: 'bg-[#58a6ff]',
  maintainer: 'bg-[#f0883e]',
  collaborator: 'bg-[#39c5cf]',
};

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

/** ワールド見出しから「World X: 」プレフィックスを外しスッキリ見せる */
function stripWorldPrefix(title: string): string {
  return title.replace(/^World\s+\d+:\s*/, '');
}

/**
 * GitHubネイティブ設計のキャンペーンマップ画面。
 * - 左サイドバー: 9×4 GitHub貢献ヒートマップ型進捗マトリクス・ワールド索引・ランク/バックアップ操作
 * - 右メイン領域: GitHub Issues風フィルタバー・SVGコミットグラフ軌道で連なるステージ一覧
 * - 実績バッジ（20種）は専用モーダルに格納し、メイン画面の視覚ノイズを最小化
 */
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
  const [showAchievementsModal, setShowAchievementsModal] = useState(false);
  const [hoveredStageId, setHoveredStageId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!showAchievementsModal) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAchievementsModal(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [showAchievementsModal]);

  const totalXp = getTotalXp(progress);
  const totalStars = getTotalStars(progress);
  const maxStars = STAGES.length * 3;
  const clearedCount = Object.keys(progress.clearedStages).length;
  const rank = getRankInfo(totalXp);
  const achievements = getAchievementStatuses(progress);
  const unlockedAchievementCount = achievements.filter((a) => a.unlocked).length;

  const nextRecommendedId =
    STAGE_IDS_IN_ORDER.find(
      (id) => !progress.clearedStages[id] && isStageUnlocked(STAGE_IDS_IN_ORDER, id, progress),
    ) ?? null;
  const nextRecommendedStage = nextRecommendedId ? getStageById(nextRecommendedId) ?? null : null;

  const hoveredStage = hoveredStageId ? getStageById(hoveredStageId) ?? null : null;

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

        return { world, allStages, matchedStages };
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
      .then((text) => onImportProgress(text))
      .catch(() => onImportProgress(''))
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
    <div className="mx-auto max-w-[1200px] px-4 sm:px-6 pb-12">
      {/* オープンなマストヘッド（余計なカード枠を排し、画面の主役をステージ一覧へ） */}
      <header className="flex flex-col gap-4 border-b border-[#21262d] py-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 font-mono text-[11px] text-[#8b949e]">
            <span>campaign</span>
            <span className="text-[#484f58]">/</span>
            <span className="text-[#c9d1d9]">main</span>
            <span className="text-[#484f58]">·</span>
            <span className="tabular-nums">
              全{WORLDS.length}ワールド・{STAGES.length}ステージ（1-1〜11-4）
            </span>
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-[#e6edf3]">
            ステージセレクト
          </h1>
          <p className="text-xs sm:text-sm text-[#8b949e]">
            開発者（PR送信）と管理者（レビュー・保護）を往復し、本物の Git コマンドで 1 ステージずつ攻略
          </p>
        </div>

        {/* プライマリCTA（続きから / 開始）＋ サンドボックス */}
        <div
          id="quick-resume-card"
          className="flex flex-wrap items-center gap-2 shrink-0"
        >
          {nextRecommendedStage ? (
            <button
              id="quick-resume-btn"
              type="button"
              onClick={() => onSelectStage(nextRecommendedStage.id)}
              className="inline-flex items-center gap-2 rounded-md border border-[#3fb950]/40 bg-[#238636] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2ea043] transition-colors"
            >
              <span>
                {clearedCount === 0
                  ? `STAGE ${nextRecommendedStage.code} から始める`
                  : `続きから：STAGE ${nextRecommendedStage.code}`}
              </span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          ) : (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-[#e3b341]/40 bg-[#d29922]/15 px-3 py-2 text-xs font-semibold text-[#f2cc60]">
              <Crown className="h-3.5 w-3.5" />
              全{STAGES.length}ステージ制覇済み
            </span>
          )}

          <button
            id="open-sandbox-btn"
            type="button"
            onClick={onOpenSandbox}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3 py-2 text-xs font-medium text-[#c9d1d9] hover:bg-[#30363d] hover:text-[#e6edf3] transition-colors"
          >
            <FlaskConical className="h-3.5 w-3.5 text-[#8b949e]" />
            <span>サンドボックス</span>
          </button>
        </div>
      </header>

      {/* モバイル用ワールドクイック切替（lg未満のみ表示・縦スクロール消費を抑える） */}
      <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[#21262d] py-2.5 lg:hidden">
        <button
          type="button"
          onClick={() => setSelectedWorldFilter('all')}
          className={`shrink-0 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
            selectedWorldFilter === 'all'
              ? 'bg-[#21262d] text-[#e6edf3]'
              : 'text-[#8b949e] hover:text-[#e6edf3]'
          }`}
        >
          すべて ({STAGES.length})
        </button>
        {WORLDS.map((w) => {
          const wCleared = w.stageIds.filter((id) => Boolean(progress.clearedStages[id])).length;
          const active = selectedWorldFilter === w.id;
          return (
            <button
              key={w.id}
              type="button"
              onClick={() => setSelectedWorldFilter(w.id)}
              className={`inline-flex shrink-0 items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#21262d] text-[#e6edf3]'
                  : 'text-[#8b949e] hover:text-[#e6edf3]'
              }`}
            >
              <span className="font-mono">W{w.id}</span>
              <span className="font-mono text-[10px] text-[#6e7681] tabular-nums">
                {wCleared}/4
              </span>
            </button>
          );
        })}
      </div>

      {/* メイン2カラム：PCは左サイドバー＋右ステージ一覧、モバイルはステージ一覧を先頭に配置 */}
      <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-[264px_1fr] lg:gap-8 items-start">
        {/* 左サイドバー（モバイル時は下段へ、PC時は720pでも全操作へ届く独立スクロール） */}
        <aside className="order-2 lg:order-1 space-y-4 lg:sticky lg:top-[68px] lg:max-h-[calc(100vh-84px)] lg:overflow-y-auto lg:pr-1">
          {/* 9×4 GitHub貢献グラフ型 学習進捗マトリクス */}
          <section aria-label="学習進捗ヒートマップ" className="space-y-2">
            <div className="flex items-baseline justify-between">
              <h2 className="text-xs font-semibold text-[#c9d1d9]">学習マトリクス</h2>
              <span className="font-mono text-[11px] text-[#8b949e] tabular-nums">
                {clearedCount}/{STAGES.length} クリア · ★{totalStars}/{maxStars}
              </span>
            </div>

            <div className="rounded-md border border-[#21262d] bg-[#010409]/70 p-2.5">
              {/* ワールド番号列ヘッダー（1〜11） */}
              <div className="grid grid-cols-11 gap-1 mb-1">
                {WORLDS.map((w) => (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() =>
                      setSelectedWorldFilter((cur) => (cur === w.id ? 'all' : w.id))
                    }
                    title={`World ${w.id} で絞り込む`}
                    className={`text-center font-mono text-[9px] tabular-nums transition-colors ${
                      selectedWorldFilter === w.id
                        ? 'font-bold text-[#e6edf3]'
                        : 'text-[#6e7681] hover:text-[#c9d1d9]'
                    }`}
                  >
                    {w.id}
                  </button>
                ))}
              </div>

              {/* 4行（Step 1〜4）× 11列（World 1〜11） */}
              <div className="space-y-1">
                {[0, 1, 2, 3].map((stepIdx) => (
                  <div key={stepIdx} className="grid grid-cols-11 gap-1">
                    {WORLDS.map((w) => {
                      const sid = w.stageIds[stepIdx];
                      const stg = getStageById(sid);
                      const rec = progress.clearedStages[sid];
                      const unlocked = isStageUnlocked(STAGE_IDS_IN_ORDER, sid, progress);
                      const isNext = sid === nextRecommendedId;

                      let cellClass = 'bg-[#161b22] border-[#21262d] cursor-default';
                      if (rec) {
                        if (rec.stars === 3) {
                          cellClass = 'bg-[#39d353] border-[#39d353]/80 cursor-pointer';
                        } else if (rec.stars === 2) {
                          cellClass = 'bg-[#26a641] border-[#3fb950]/70 cursor-pointer';
                        } else {
                          cellClass = 'bg-[#006d32] border-[#26a641]/70 cursor-pointer';
                        }
                      } else if (isNext) {
                        cellClass = 'bg-[#1f6feb]/45 border-[#58a6ff] cursor-pointer';
                      } else if (unlocked) {
                        cellClass = 'bg-[#21262d] border-[#484f58] cursor-pointer';
                      }

                      return (
                        <button
                          key={sid}
                          type="button"
                          disabled={!unlocked}
                          onMouseEnter={() => setHoveredStageId(sid)}
                          onMouseLeave={() => setHoveredStageId((cur) => (cur === sid ? null : cur))}
                          onFocus={() => setHoveredStageId(sid)}
                          onClick={() => {
                            if (unlocked) onSelectStage(sid);
                          }}
                          aria-label={
                            stg
                              ? `STAGE ${stg.code}: ${stg.title}${rec ? `（★${rec.stars}クリア）` : unlocked ? '（挑戦可能）' : '（ロック中）'}`
                              : sid
                          }
                          className={`gh-contrib-cell aspect-square w-full rounded-[3px] border ${cellClass}`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>

              {/* ホバー中のステージ詳細プレビュー or 凡例 */}
              <div className="mt-2 flex items-center justify-between gap-2 border-t border-[#21262d] pt-2 text-[10px]">
                {hoveredStage ? (
                  <div className="truncate text-[#c9d1d9]">
                    <span className="font-mono text-[#79c0ff] mr-1">{hoveredStage.code}</span>
                    <span>{hoveredStage.title}</span>
                  </div>
                ) : (
                  <>
                    <span className="text-[#6e7681]">ヒント未使用で★★★</span>
                    <div className="flex items-center gap-1 text-[#6e7681]">
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#161b22] border border-[#21262d]" />
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#006d32]" />
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#26a641]" />
                      <span className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[#39d353]" />
                    </div>
                  </>
                )}
              </div>
            </div>
          </section>

          {/* ワールド索引ナビゲーション（デスクトップ左カラム） */}
          <nav aria-label="ワールド索引" className="hidden lg:block space-y-0.5">
            <div className="px-2 pb-1 text-[11px] font-semibold text-[#8b949e]">
              チャプター一覧
            </div>
            <button
              type="button"
              onClick={() => setSelectedWorldFilter('all')}
              className={`relative flex w-full items-center justify-between rounded-md px-2.5 py-1 text-left text-xs transition-colors ${
                selectedWorldFilter === 'all'
                  ? 'bg-[#161b22] font-semibold text-[#e6edf3]'
                  : 'text-[#8b949e] hover:bg-[#161b22]/60 hover:text-[#e6edf3]'
              }`}
            >
              {selectedWorldFilter === 'all' && (
                <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r bg-[#f78166]" />
              )}
              <span>すべてのワールド</span>
              <span className="font-mono text-[11px] text-[#6e7681] tabular-nums">
                {clearedCount}/{STAGES.length}
              </span>
            </button>

            {WORLDS.map((w) => {
              const wCleared = w.stageIds.filter((id) => Boolean(progress.clearedStages[id])).length;
              const complete = wCleared === w.stageIds.length;
              const active = selectedWorldFilter === w.id;
              const meta = WORLD_META[w.id];
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => setSelectedWorldFilter(w.id)}
                  className={`relative flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-1 text-left text-xs transition-colors ${
                    active
                      ? 'bg-[#161b22] font-semibold text-[#e6edf3]'
                      : 'text-[#8b949e] hover:bg-[#161b22]/60 hover:text-[#e6edf3]'
                  }`}
                >
                  {active && (
                    <span className="absolute left-0 top-1 bottom-1 w-[3px] rounded-r bg-[#f78166]" />
                  )}
                  <span className="flex min-w-0 items-center gap-2">
                    <span className="font-mono text-[11px] text-[#6e7681] tabular-nums">
                      {String(w.id).padStart(2, '0')}
                    </span>
                    <span className="truncate">{meta?.shortTitle ?? stripWorldPrefix(w.title)}</span>
                  </span>
                  <span
                    className={`shrink-0 font-mono text-[11px] tabular-nums ${
                      complete ? 'text-[#3fb950]' : 'text-[#6e7681]'
                    }`}
                  >
                    {complete ? '✓' : `${wCleared}/4`}
                  </span>
                </button>
              );
            })}
          </nav>

          {/* ランクメーター＆静かなユーティリティメニュー */}
          <div className="space-y-3 border-t border-[#21262d] pt-4">
            <div className="space-y-1.5">
              <div className="flex items-baseline justify-between text-xs">
                <span className="font-semibold text-[#e6edf3]">
                  Lv.{rank.level} {rank.title}
                </span>
                <span className="font-mono text-[11px] text-[#8b949e] tabular-nums">
                  {rank.nextLevelXp !== null
                    ? `あと ${rank.nextLevelXp - totalXp} XP`
                    : `${totalXp} XP (MAX)`}
                </span>
              </div>
              <div className="h-1 w-full overflow-hidden rounded-full bg-[#21262d]">
                <div
                  className="h-full rounded-full bg-[#3fb950] transition-all duration-300"
                  style={{ width: `${rank.progressPercent}%` }}
                />
              </div>
            </div>

            {/* 全ステージ解放トグル */}
            <label
              htmlFor="unlock-all-toggle"
              className="flex cursor-pointer items-center justify-between gap-2 py-0.5 text-xs text-[#c9d1d9] select-none"
            >
              <span>全ステージを解放</span>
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
            </label>

            {/* 実績・図鑑・バックアップ・リセット */}
            <div className="space-y-1 border-t border-[#21262d] pt-3 text-xs">
              <button
                id="toggle-achievements-btn"
                type="button"
                onClick={() => setShowAchievementsModal((v) => !v)}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[#c9d1d9] hover:bg-[#161b22] hover:text-[#e6edf3] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <Trophy className="h-3.5 w-3.5 text-[#e3b341]" />
                  実績バッジ
                </span>
                <span className="font-mono text-[11px] text-[#8b949e] tabular-nums">
                  {unlockedAchievementCount}/{achievements.length}
                </span>
              </button>

              <button
                id="open-guide-from-map-btn"
                type="button"
                onClick={onOpenCommandGuide}
                className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-[#c9d1d9] hover:bg-[#161b22] hover:text-[#e6edf3] transition-colors"
              >
                <span className="inline-flex items-center gap-2">
                  <BookOpen className="h-3.5 w-3.5 text-[#8b949e]" />
                  Gitコマンド図鑑
                </span>
                <kbd className="rounded border border-[#30363d] bg-[#0d1117] px-1 font-mono text-[10px] text-[#8b949e]">
                  ?
                </kbd>
              </button>

              <div className="flex items-center gap-1 pt-1">
                <button
                  id="export-progress-btn"
                  type="button"
                  onClick={handleExportProgress}
                  title="現在の進捗を JSON ファイルとして保存"
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-[#30363d] bg-[#161b22] px-2 py-1.5 text-[11px] text-[#c9d1d9] hover:bg-[#21262d] transition-colors"
                >
                  <Download className="h-3 w-3 text-[#8b949e]" />
                  バックアップ
                </button>
                <button
                  id="import-progress-btn"
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  title="JSON バックアップから進捗を復元"
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-md border border-[#30363d] bg-[#161b22] px-2 py-1.5 text-[11px] text-[#c9d1d9] hover:bg-[#21262d] transition-colors"
                >
                  <Upload className="h-3 w-3 text-[#8b949e]" />
                  復元
                </button>
                <input
                  ref={fileInputRef}
                  id="import-progress-input"
                  type="file"
                  accept="application/json,.json"
                  onChange={handleFileChange}
                  className="hidden"
                />
              </div>

              <div className="pt-1">
                {confirmingReset ? (
                  <div className="rounded-md border border-[#f85149]/40 bg-[#da3633]/10 p-2 space-y-2 text-[11px]">
                    <p className="text-[#ffdcd7]">すべての進捗を初期化しますか？</p>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          onResetAllProgress();
                          setConfirmingReset(false);
                        }}
                        className="flex-1 rounded bg-[#da3633] py-1 font-semibold text-white hover:bg-[#f85149]"
                      >
                        初期化する
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingReset(false)}
                        className="flex-1 rounded border border-[#30363d] bg-[#21262d] py-1 text-[#c9d1d9]"
                      >
                        やめる
                      </button>
                    </div>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingReset(true)}
                    className="inline-flex items-center gap-1.5 px-2 py-1 text-[11px] text-[#6e7681] hover:text-[#ff7b72] transition-colors"
                  >
                    <RotateCcw className="h-3 w-3" />
                    進捗データをリセット
                  </button>
                )}
              </div>
            </div>
          </div>
        </aside>

        {/* 右メイン領域：統一フィルタバー ＋ Gitコミットグラフ型ステージトラック */}
        <section aria-label="ステージ一覧" className="order-1 lg:order-2 min-w-0 space-y-4">
          {/* GitHub Issues風の1本化された検索＆ロール絞り込みバー */}
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center rounded-md border border-[#30363d] bg-[#161b22] p-1.5">
            <div className="relative flex-1 min-w-0">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6e7681]" />
              <input
                id="map-stage-search-input"
                type="text"
                value={stageSearch}
                onChange={(e) => setStageSearch(e.target.value)}
                placeholder="ステージ・コマンド検索（例: bisect, rebase, SQL, 8-4）"
                className="w-full rounded bg-[#0d1117] border border-[#21262d] py-1.5 pl-8 pr-7 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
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

            <div
              role="group"
              aria-label="ロール絞り込み"
              className="flex flex-wrap items-center gap-0.5 rounded bg-[#0d1117] p-0.5 border border-[#21262d]"
            >
              {ROLE_FILTERS.map((rf) => {
                const active = selectedRoleFilter === rf.id;
                return (
                  <button
                    key={rf.id}
                    id={`role-filter-${rf.id}`}
                    type="button"
                    onClick={() => setSelectedRoleFilter(rf.id)}
                    className={`rounded px-2.5 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-[#21262d] text-[#e6edf3]'
                        : 'text-[#8b949e] hover:text-[#e6edf3]'
                    }`}
                  >
                    {rf.label}
                  </button>
                );
              })}
            </div>
          </div>

          {isFiltering && (
            <div className="flex items-center justify-between px-0.5 text-xs text-[#8b949e]">
              <span>
                該当:{' '}
                <strong className="font-mono text-[#e6edf3] tabular-nums">
                  {totalMatchedStages}
                </strong>
                /{STAGES.length} ステージ
              </span>
              <button
                type="button"
                onClick={clearAllFilters}
                className="text-[#58a6ff] hover:underline"
              >
                絞り込みをクリア
              </button>
            </div>
          )}

          {/* ワールド別 コミットグラフ型ステージトラック */}
          {filteredWorldGroups.length === 0 ? (
            <div className="rounded-md border border-[#30363d] bg-[#161b22]/50 px-6 py-12 text-center space-y-2.5">
              <p className="text-sm font-medium text-[#e6edf3]">
                条件に一致するステージがありません
              </p>
              <p className="text-xs text-[#8b949e]">
                キーワードやロール・チャプターの絞り込みを解除してご確認ください。
              </p>
              <button
                type="button"
                onClick={clearAllFilters}
                className="mt-1 inline-flex items-center rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs font-medium text-[#e6edf3] hover:bg-[#30363d]"
              >
                すべて表示
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {filteredWorldGroups.map(({ world, allStages, matchedStages }) => {
                const worldClearedCount = allStages.filter((s) =>
                  Boolean(progress.clearedStages[s.id]),
                ).length;
                const worldCompleted = worldClearedCount === allStages.length;
                const meta = WORLD_META[world.id];

                return (
                  <article
                    key={world.id}
                    aria-label={world.title}
                    className="overflow-hidden rounded-md border border-[#30363d] bg-[#0d1117]"
                  >
                    {/* GitHub マイルストーン風ワールドヘッダー */}
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#30363d] bg-[#161b22] px-4 py-2.5">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <span className="font-mono text-[11px] text-[#8b949e]">
                          {meta?.branch ?? `world-${world.id}`}
                        </span>
                        <span className="text-[#484f58]">/</span>
                        <h2 className="text-sm font-semibold text-[#e6edf3] truncate">
                          {stripWorldPrefix(world.title)}
                        </h2>
                        <span className="inline-flex items-center gap-1.5 text-[11px] text-[#8b949e]">
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${ROLE_DOT_COLOR[world.role]}`}
                          />
                          {ROLE_META[world.role].shortLabel}
                        </span>
                      </div>

                      <div className="flex items-center gap-2.5 shrink-0">
                        <div className="hidden sm:block h-1.5 w-16 overflow-hidden rounded-full bg-[#21262d]">
                          <div
                            className="h-full rounded-full bg-[#3fb950] transition-all"
                            style={{
                              width: `${Math.round((worldClearedCount / Math.max(1, allStages.length)) * 100)}%`,
                            }}
                          />
                        </div>
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            worldCompleted ? 'font-semibold text-[#3fb950]' : 'text-[#8b949e]'
                          }`}
                        >
                          {worldClearedCount}/{allStages.length}
                        </span>
                      </div>
                    </div>

                    {/* コミットグラフ軌道付きステージ行リスト */}
                    <ol className="divide-y divide-[#21262d]">
                      {matchedStages.map((stage, idx) => {
                        const unlocked = isStageUnlocked(STAGE_IDS_IN_ORDER, stage.id, progress);
                        const record = progress.clearedStages[stage.id];
                        const isCleared = Boolean(record);
                        const isNext = stage.id === nextRecommendedId;
                        const isFirst = idx === 0;
                        const isLast = idx === matchedStages.length - 1;
                        const prevStage = idx > 0 ? matchedStages[idx - 1] : null;
                        const prevCleared = prevStage
                          ? Boolean(progress.clearedStages[prevStage.id])
                          : false;

                        return (
                          <li key={stage.id}>
                            <button
                              id={`play-stage-${stage.id}-btn`}
                              type="button"
                              disabled={!unlocked}
                              onClick={() => onSelectStage(stage.id)}
                              className={`gh-stage-row group flex w-full items-stretch text-left ${
                                !unlocked ? 'cursor-not-allowed opacity-55' : 'cursor-pointer'
                              } ${isNext ? 'bg-[#161b22]/55' : ''}`}
                            >
                              {/* 左端：縦の Git コミットグラフ軌道 */}
                              <div
                                aria-hidden="true"
                                className="relative flex w-11 shrink-0 items-center justify-center"
                              >
                                {!isFirst && (
                                  <span
                                    className={`absolute top-0 bottom-1/2 left-1/2 w-[2px] -translate-x-1/2 ${
                                      prevCleared ? 'bg-[#238636]' : 'bg-[#21262d]'
                                    }`}
                                  />
                                )}
                                {!isLast && (
                                  <span
                                    className={`absolute top-1/2 bottom-0 left-1/2 w-[2px] -translate-x-1/2 ${
                                      isCleared ? 'bg-[#238636]' : 'bg-[#21262d]'
                                    }`}
                                  />
                                )}

                                {/* コミットノード本体 */}
                                {isCleared ? (
                                  <span className="relative z-10 flex h-4 w-4 items-center justify-center rounded-full bg-[#238636] text-white ring-2 ring-[#0d1117]">
                                    <Check className="h-2.5 w-2.5 stroke-[3]" />
                                  </span>
                                ) : isNext ? (
                                  <span className="relative z-10 flex h-4 w-4 items-center justify-center rounded-full border-2 border-[#58a6ff] bg-[#0d1117] ring-2 ring-[#0d1117]">
                                    <span className="h-1.5 w-1.5 rounded-full bg-[#58a6ff]" />
                                  </span>
                                ) : stage.isBoss && unlocked ? (
                                  <span className="relative z-10 h-3.5 w-3.5 rotate-45 rounded-[2px] border-2 border-[#f0883e] bg-[#0d1117] ring-2 ring-[#0d1117]" />
                                ) : unlocked ? (
                                  <span className="relative z-10 h-3 w-3 rounded-full border-2 border-[#8b949e] bg-[#0d1117] ring-2 ring-[#0d1117]" />
                                ) : (
                                  <span className="relative z-10 h-2.5 w-2.5 rounded-full bg-[#30363d] ring-2 ring-[#0d1117]" />
                                )}
                              </div>

                              {/* 中央：ステージ情報 */}
                              <div className="min-w-0 flex-1 py-3 pr-3">
                                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                  <span className="font-mono text-xs font-semibold text-[#8b949e] tabular-nums">
                                    {stage.code}
                                  </span>
                                  <span
                                    className={`text-sm font-medium leading-snug transition-colors ${
                                      unlocked
                                        ? 'text-[#e6edf3] group-hover:text-[#58a6ff]'
                                        : 'text-[#8b949e]'
                                    }`}
                                  >
                                    {stage.title}
                                  </span>
                                  {stage.isBoss && (
                                    <span className="rounded border border-[#f0883e]/40 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-[#f0883e]">
                                      BOSS
                                    </span>
                                  )}
                                  {isNext && (
                                    <span className="font-mono text-[10px] font-semibold text-[#58a6ff]">
                                      ← HEAD
                                    </span>
                                  )}
                                </div>

                                <p className="mt-0.5 text-xs text-[#8b949e] line-clamp-1">
                                  {stage.subtitle}
                                </p>

                                <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 font-mono text-[11px] text-[#6e7681]">
                                  {stage.commandsLearned.map((cmd, cIdx) => (
                                    <span key={cmd} className="inline-flex items-center gap-1.5">
                                      {cIdx > 0 && (
                                        <span aria-hidden="true" className="text-[#30363d]">
                                          ·
                                        </span>
                                      )}
                                      <span className="whitespace-nowrap">{cmd}</span>
                                    </span>
                                  ))}
                                </div>
                              </div>

                              {/* 右端：XP・★評価・起動ヒント */}
                              <div className="flex shrink-0 items-center gap-3 pr-3.5 sm:pr-4">
                                <span className="hidden sm:inline font-mono text-[11px] text-[#6e7681] tabular-nums">
                                  +{stage.xpReward} XP
                                </span>

                                {isCleared && record ? (
                                  <div
                                    className="flex items-center gap-0.5"
                                    aria-label={`獲得評価 ${record.stars}つ星`}
                                  >
                                    {[1, 2, 3].map((n) => (
                                      <Star
                                        key={n}
                                        className={`h-3.5 w-3.5 ${
                                          record.stars >= n
                                            ? 'fill-[#e3b341] text-[#e3b341]'
                                            : 'text-[#30363d]'
                                        }`}
                                      />
                                    ))}
                                  </div>
                                ) : null}

                                {!unlocked ? (
                                  <Lock className="h-3.5 w-3.5 text-[#484f58]" />
                                ) : isNext ? (
                                  <span className="rounded bg-[#238636] px-2.5 py-1 text-[11px] font-semibold text-white group-hover:bg-[#2ea043] transition-colors">
                                    開始
                                  </span>
                                ) : (
                                  <ChevronRight className="h-4 w-4 text-[#484f58] group-hover:translate-x-0.5 group-hover:text-[#e6edf3] transition-all" />
                                )}
                              </div>
                            </button>
                          </li>
                        );
                      })}
                    </ol>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* 実績バッジモーダル（メイン画面の散らかりを防ぎ、閲覧時は快適に一覧） */}
      {showAchievementsModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="achievements-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAchievementsModal(false);
          }}
        >
          <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg border border-[#30363d] bg-[#161b22] shadow-2xl animate-modal-pop">
            <div className="flex items-center justify-between border-b border-[#30363d] bg-[#0d1117] px-4 py-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#e3b341]" />
                <h2 id="achievements-modal-title" className="text-sm font-semibold text-[#e6edf3]">
                  実績バッジ一覧
                </h2>
                <span className="font-mono text-xs text-[#8b949e] tabular-nums">
                  ({unlockedAchievementCount}/{achievements.length})
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="hidden sm:inline font-mono text-[10px] text-[#8b949e]">
                  Esc で閉じる
                </span>
                <button
                  type="button"
                  onClick={() => setShowAchievementsModal(false)}
                  aria-label="実績バッジを閉じる"
                  className="rounded p-1 text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 overflow-y-auto p-4 sm:grid-cols-2">
              {achievements.map((ach) => (
                <div
                  key={ach.id}
                  data-achievement-item={ach.id}
                  className={`flex items-start gap-3 rounded-md border p-3 ${
                    ach.unlocked
                      ? 'border-[#e3b341]/45 bg-[#d29922]/10'
                      : 'border-[#21262d] bg-[#0d1117]/75 opacity-60'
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
                    <div className="text-xs font-semibold text-[#e6edf3]">{ach.title}</div>
                    <div className="mt-0.5 text-[11px] leading-snug text-[#8b949e]">
                      {ach.description}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
