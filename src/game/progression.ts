/**
 * プレイヤーの進行状況・XP・ランク（Lv.1〜Lv.10）・★評価・実績バッジおよび localStorage 永続化。
 */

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
  icon: 'seed' | 'star' | 'book' | 'branch' | 'pr' | 'shield' | 'conflict' | 'crown';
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
  { level: 4, title: 'ブランチ使い', minXp: 480 },
  { level: 5, title: 'マージマスター', minXp: 760 },
  { level: 6, title: 'PRコントリビューター', minXp: 1100 },
  { level: 7, title: 'スタッシュの達人', minXp: 1460 },
  { level: 8, title: 'コードガーディアン', minXp: 1860 },
  { level: 9, title: 'コンフリクト解決人', minXp: 2300 },
  { level: 10, title: 'GitRoleグランドマスター', minXp: 2750 },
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
    id: 'world1-clear',
    title: '履歴管理マスター',
    description: 'World 1（1-1〜1-3）をすべてクリアした',
    icon: 'book',
    check: (p) => ['1-1', '1-2', '1-3'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'world2-clear',
    title: 'ブランチ戦術家',
    description: 'World 2（2-1〜2-3）をすべてクリアした',
    icon: 'branch',
    check: (p) => ['2-1', '2-2', '2-3'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'world3-clear',
    title: 'PRコントリビューター',
    description: 'World 3（3-1〜3-3）を開発者ロールで完全制覇した',
    icon: 'pr',
    check: (p) => ['3-1', '3-2', '3-3'].every((id) => Boolean(p.clearedStages[id])),
  },
  {
    id: 'secret-guardian',
    title: '秘密鍵ガーディアン',
    description: 'Stage 4-2 で秘密鍵の流出を未然に阻止した',
    icon: 'shield',
    check: (p) => Boolean(p.clearedStages['4-2']),
  },
  {
    id: 'conflict-solver',
    title: 'コンフリクト解決人',
    description: 'Stage 5-2 でマージコンフリクトを解消しPRマージを完遂した',
    icon: 'conflict',
    check: (p) => Boolean(p.clearedStages['5-2']),
  },
  {
    id: 'grand-master',
    title: '全15ステージ完全制覇',
    description: 'World 1〜5 の全15ステージをすべてクリアした',
    icon: 'crown',
    check: (p) =>
      [
        '1-1', '1-2', '1-3',
        '2-1', '2-2', '2-3',
        '3-1', '3-2', '3-3',
        '4-1', '4-2', '4-3',
        '5-1', '5-2', '5-3',
      ].every((id) => Boolean(p.clearedStages[id])),
  },
];

/** デフォルトの進行状況 */
export function createEmptyProgress(): PlayerProgress {
  return {
    clearedStages: {},
    unlockAll: false,
  };
}

/** ヒント使用回数から★評価（1〜3）を算出する（ヒント未使用で★★★） */
export function calculateStars(hintsUsed: number): 1 | 2 | 3 {
  if (hintsUsed <= 0) return 3;
  if (hintsUsed === 1) return 2;
  return 1;
}

/** 合計獲得XPを算出する */
export function getTotalXp(progress: PlayerProgress): number {
  return Object.values(progress.clearedStages).reduce((sum, rec) => sum + rec.xpEarned, 0);
}

/** 合計獲得★数を算出する */
export function getTotalStars(progress: PlayerProgress): number {
  return Object.values(progress.clearedStages).reduce((sum, rec) => sum + rec.stars, 0);
}

/** 現在の実績解除状況一覧を返す */
export function getAchievementStatuses(progress: PlayerProgress): AchievementStatus[] {
  return ACHIEVEMENTS.map((def) => ({
    id: def.id,
    title: def.title,
    description: def.description,
    icon: def.icon,
    unlocked: def.check(progress),
  }));
}

/** XPから現在のランク情報（Lv.1〜Lv.10）を算出する */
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

/** 指定ステージがプレイ可能（解放済み）かどうか判定する */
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

/** ステージクリア記録を反映した新しい進行状況と新規解除実績を返す */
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

/** 旧5ステージ版（v1）の保存データがあれば新15ステージIDへ安全に引き継ぐ */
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
    if (mapped) {
      clearedStages[mapped] = rec;
    }
  }
  return {
    clearedStages,
    unlockAll: Boolean(parsed.unlockAll),
  };
}

/** localStorage から進行状況を読み込む（v1 からの自動マイグレーション対応） */
export function loadProgress(): PlayerProgress {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyProgress();
    }
    const rawV2 = window.localStorage.getItem(PROGRESS_STORAGE_KEY_V2);
    if (rawV2) {
      const parsed = JSON.parse(rawV2) as Partial<PlayerProgress>;
      return {
        clearedStages: parsed.clearedStages ?? {},
        unlockAll: Boolean(parsed.unlockAll),
      };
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

/** localStorage へ進行状況を保存する */
export function saveProgress(progress: PlayerProgress): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PROGRESS_STORAGE_KEY_V2, JSON.stringify(progress));
  } catch {
    // 無視
  }
}

/** 進行状況を初期化する */
export function clearProgressStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY_V2);
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY_V1);
  } catch {
    // 無視
  }
}
