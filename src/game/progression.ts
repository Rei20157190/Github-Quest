/**
 * プレイヤーの進行状況・XP・ランク（Lv.1〜Lv.15）・★評価・全14種実績バッジおよび localStorage 永続化。
 */

const PROGRESS_STORAGE_KEY_V3 = 'gitrole_quest_progress_v3';
const PROGRESS_STORAGE_KEY_V2 = 'gitrole_quest_progress_v2';
const PROGRESS_STORAGE_KEY_V1 = 'gitrole_quest_progress_v1';

export interface StageClearRecord {
  stars: 1 | 2 | 3;
  xpEarned: number;
  commandsCount?: number;
  clearedAt: number;
}

export interface PlayerProgress {
  clearedStages: Record<string, StageClearRecord>;
  /** デバッグ・自由練習用の全ステージ解放フラグ */
  unlockAll: boolean;
}

export interface RankInfo {
  level: number;
  title: string;
  minXp: number;
  nextLevelXp: number | null;
  progressPercent: number;
}

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  icon: 'seed' | 'star' | 'book' | 'branch' | 'pr' | 'shield' | 'conflict' | 'crown' | 'history' | 'rocket';
  check: (progress: PlayerProgress) => boolean;
}

export interface AchievementStatus {
  id: string;
  title: string;
  description: string;
  icon: AchievementDefinition['icon'];
  unlocked: boolean;
}

export const RANKS: ReadonlyArray<{ level: number; title: string; minXp: number }> = [
  { level: 1, title: 'Git見習い', minXp: 0 },
  { level: 2, title: 'ステージング見習い', minXp: 80 },
  { level: 3, title: 'コミット職人', minXp: 260 },
  { level: 4, title: 'ブランチ使い', minXp: 500 },
  { level: 5, title: 'マージマスター', minXp: 800 },
  { level: 6, title: 'PRコントリビューター', minXp: 1150 },
  { level: 7, title: 'スタッシュの達人', minXp: 1550 },
  { level: 8, title: 'コードレビュアー', minXp: 2000 },
  { level: 9, title: 'コードガーディアン', minXp: 2500 },
  { level: 10, title: 'コンフリクト解決人', minXp: 3050 },
  { level: 11, title: 'リリース司令官', minXp: 3650 },
  { level: 12, title: '履歴修復エンジニア', minXp: 4250 },
  { level: 13, title: 'タイムトラベラー', minXp: 4850 },
  { level: 14, title: 'リベース達人', minXp: 5450 },
  { level: 15, title: 'GitRoleレジェンド', minXp: 6000 },
];

const ALL_28_IDS = [
  '1-1', '1-2', '1-3', '1-4',
  '2-1', '2-2', '2-3', '2-4',
  '3-1', '3-2', '3-3', '3-4',
  '4-1', '4-2', '4-3', '4-4',
  '5-1', '5-2', '5-3', '5-4',
  '6-1', '6-2', '6-3', '6-4',
  '7-1', '7-2', '7-3', '7-4',
];

export const ACHIEVEMENTS: ReadonlyArray<AchievementDefinition> = [
  {
    id: 'first-commit',
    title: 'はじめの一歩',
    description: 'Stage 1-1 で最初のコミットを記録した',
    icon: 'seed',
    check: (p) => Boolean(p.clearedStages['1-1']),
  },
  {
    id: 'perfect-star',
    title: 'ノーヒント職人',
    description: 'いずれかのステージをヒント未使用（★★★）でクリアした',
    icon: 'star',
    check: (p) => Object.values(p.clearedStages).some((r) => r.stars === 3),
  },
  {
    id: 'star-hunter-30',
    title: 'スターコレクター',
    description: '累計★を 30 個以上獲得した',
    icon: 'star',
    check: (p) => getTotalStars(p) >= 30,
  },
  {
    id: 'world1-clear',
    title: '履歴管理マスター',
    description: 'World 1（1-1〜1-4）をすべてクリアした',
    icon: 'book',
    check: (p) => ['1-1', '1-2', '1-3', '1-4'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'world2-clear',
    title: 'ブランチ戦術家',
    description: 'World 2（2-1〜2-4）をすべてクリアした',
    icon: 'branch',
    check: (p) => ['2-1', '2-2', '2-3', '2-4'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'world3-clear',
    title: 'PRコントリビューター',
    description: 'World 3（3-1〜3-4）を開発者ロールで完全制覇した',
    icon: 'pr',
    check: (p) => ['3-1', '3-2', '3-3', '3-4'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'secret-guardian',
    title: '秘密鍵ガーディアン',
    description: 'Stage 4-2 で秘密鍵の流出を未然に阻止した',
    icon: 'shield',
    check: (p) => Boolean(p.clearedStages['4-2']),
  },
  {
    id: 'world4-clear',
    title: '鉄壁のコードガーディアン',
    description: 'World 4（4-1〜4-4）を管理者ロールで完全制覇した',
    icon: 'shield',
    check: (p) => ['4-1', '4-2', '4-3', '4-4'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'conflict-solver',
    title: 'コンフリクト解決人',
    description: 'Stage 5-2 でマージコンフリクトを解消しPRマージを完遂した',
    icon: 'conflict',
    check: (p) => Boolean(p.clearedStages['5-2']),
  },
  {
    id: 'world5-clear',
    title: 'リリース司令官',
    description: 'World 5（5-1〜5-4）を制覇し v2.0.0 タグを出荷した',
    icon: 'rocket',
    check: (p) => ['5-1', '5-2', '5-3', '5-4'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'reflog-rescuer',
    title: 'タイムトラベラー',
    description: 'Stage 6-4 で消えたコミットを git reflog から救出した',
    icon: 'history',
    check: (p) => Boolean(p.clearedStages['6-4']),
  },
  {
    id: 'world6-clear',
    title: '履歴修復マスター',
    description: 'World 6（6-1〜6-4）の修復・レスキューを完全制覇した',
    icon: 'history',
    check: (p) => ['6-1', '6-2', '6-3', '6-4'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'world7-clear',
    title: '上級チーム戦略家',
    description: 'World 7（7-1〜7-4）をすべて攻略し v3.0.0 を出荷した',
    icon: 'rocket',
    check: (p) => ['7-1', '7-2', '7-3', '7-4'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'grand-master',
    title: '全28ステージ完全制覇',
    description: 'World 1〜7 の全28ステージをすべてクリアした',
    icon: 'crown',
    check: (p) => ALL_28_IDS.every((id) => Boolean(p.clearedStages[id])),
  },
];

export function createEmptyProgress(): PlayerProgress {
  return { clearedStages: {}, unlockAll: false };
}

export function calculateStars(hintsUsed: number): 1 | 2 | 3 {
  if (hintsUsed <= 0) return 3;
  if (hintsUsed === 1) return 2;
  return 1;
}

export function getTotalXp(progress: PlayerProgress): number {
  return Object.values(progress.clearedStages).reduce((sum, rec) => sum + rec.xpEarned, 0);
}

export function getTotalStars(progress: PlayerProgress): number {
  return Object.values(progress.clearedStages).reduce((sum, rec) => sum + rec.stars, 0);
}

export function getAchievementStatuses(progress: PlayerProgress): AchievementStatus[] {
  return ACHIEVEMENTS.map((def) => ({
    id: def.id,
    title: def.title,
    description: def.description,
    icon: def.icon,
    unlocked: def.check(progress),
  }));
}

export function getRankInfo(xp: number): RankInfo {
  let current = RANKS[0];
  let next: (typeof RANKS)[number] | null = RANKS[1] ?? null;

  for (let i = 0; i < RANKS.length; i++) {
    if (xp >= RANKS[i].minXp) {
      current = RANKS[i];
      next = RANKS[i + 1] ?? null;
    }
  }

  if (!next) {
    return {
      level: current.level,
      title: current.title,
      minXp: current.minXp,
      nextLevelXp: null,
      progressPercent: 100,
    };
  }

  const span = Math.max(1, next.minXp - current.minXp);
  const ratio = Math.min(1, Math.max(0, (xp - current.minXp) / span));
  return {
    level: current.level,
    title: current.title,
    minXp: current.minXp,
    nextLevelXp: next.minXp,
    progressPercent: Math.round(ratio * 100),
  };
}

export function isStageUnlocked(
  stageIdsInOrder: string[],
  stageId: string,
  progress: PlayerProgress,
): boolean {
  if (progress.unlockAll) return true;
  const idx = stageIdsInOrder.indexOf(stageId);
  if (idx <= 0) return true;
  const prevStageId = stageIdsInOrder[idx - 1];
  return Boolean(progress.clearedStages[prevStageId]);
}

export function recordStageClear(
  progress: PlayerProgress,
  stageId: string,
  xpReward: number,
  hintsUsed: number,
  commandsCount?: number,
): {
  next: PlayerProgress;
  stars: 1 | 2 | 3;
  isFirstClear: boolean;
  xpGainedNow: number;
  newlyUnlockedAchievements: AchievementStatus[];
} {
  const beforeUnlocked = new Set(
    getAchievementStatuses(progress)
      .filter((a) => a.unlocked)
      .map((a) => a.id),
  );

  const stars = calculateStars(hintsUsed);
  const existing = progress.clearedStages[stageId];
  const isFirstClear = !existing;
  const bestStars = existing ? (Math.max(existing.stars, stars) as 1 | 2 | 3) : stars;
  const xpEarned = Math.max(existing?.xpEarned ?? 0, xpReward);
  const xpGainedNow = isFirstClear ? xpReward : 0;

  const next: PlayerProgress = {
    ...progress,
    clearedStages: {
      ...progress.clearedStages,
      [stageId]: {
        stars: bestStars,
        xpEarned,
        commandsCount,
        clearedAt: Date.now(),
      },
    },
  };

  const newlyUnlockedAchievements = getAchievementStatuses(next).filter(
    (a) => a.unlocked && !beforeUnlocked.has(a.id),
  );

  return {
    next,
    stars,
    isFirstClear,
    xpGainedNow,
    newlyUnlockedAchievements,
  };
}

/** 旧15ステージ版（v2）から28ステージ版（v3）へ安全にマッピング引継ぎ */
function migrateV2Progress(rawV2: string): PlayerProgress {
  const parsed = JSON.parse(rawV2) as Partial<PlayerProgress>;
  const mapV2ToV3: Record<string, string> = {
    '1-1': '1-1',
    '1-2': '1-2',
    '1-3': '1-4',
    '2-1': '2-1',
    '2-2': '2-2',
    '2-3': '2-4',
    '3-1': '3-1',
    '3-2': '3-2',
    '3-3': '3-4',
    '4-1': '4-1',
    '4-2': '4-2',
    '4-3': '4-4',
    '5-1': '5-1',
    '5-2': '5-2',
    '5-3': '5-4',
  };
  const clearedStages: Record<string, StageClearRecord> = {};
  for (const [oldId, rec] of Object.entries(parsed.clearedStages ?? {})) {
    const mapped = mapV2ToV3[oldId];
    if (mapped) clearedStages[mapped] = rec;
  }
  return { clearedStages, unlockAll: Boolean(parsed.unlockAll) };
}

function migrateV1Progress(rawV1: string): PlayerProgress {
  const parsed = JSON.parse(rawV1) as Partial<PlayerProgress>;
  const legacyMap: Record<string, string> = {
    'stage-1': '1-1',
    'stage-2': '2-1',
    'stage-3': '3-2',
    'stage-4': '4-2',
    'stage-5': '5-2',
  };
  const clearedStages: Record<string, StageClearRecord> = {};
  for (const [oldId, rec] of Object.entries(parsed.clearedStages ?? {})) {
    const mapped = legacyMap[oldId];
    if (mapped) clearedStages[mapped] = rec;
  }
  return { clearedStages, unlockAll: Boolean(parsed.unlockAll) };
}

export function loadProgress(): PlayerProgress {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyProgress();
    }
    const rawV3 = window.localStorage.getItem(PROGRESS_STORAGE_KEY_V3);
    if (rawV3) {
      const parsed = JSON.parse(rawV3) as Partial<PlayerProgress>;
      return {
        clearedStages: parsed.clearedStages ?? {},
        unlockAll: Boolean(parsed.unlockAll),
      };
    }
    const rawV2 = window.localStorage.getItem(PROGRESS_STORAGE_KEY_V2);
    if (rawV2) {
      const migrated = migrateV2Progress(rawV2);
      saveProgress(migrated);
      return migrated;
    }
    const rawV1 = window.localStorage.getItem(PROGRESS_STORAGE_KEY_V1);
    if (rawV1) {
      const migrated = migrateV1Progress(rawV1);
      saveProgress(migrated);
      return migrated;
    }
    return createEmptyProgress();
  } catch {
    return createEmptyProgress();
  }
}

export function saveProgress(progress: PlayerProgress): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PROGRESS_STORAGE_KEY_V3, JSON.stringify(progress));
  } catch {
    // 無視
  }
}

export function clearProgressStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY_V3);
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY_V2);
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY_V1);
  } catch {
    // 無視
  }
}
