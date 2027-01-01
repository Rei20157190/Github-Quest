/**
 * プレイヤーの進行状況・XP・ランク（Lv.1〜Lv.6）・★評価の計算および localStorage 永続化。
 */

const PROGRESS_STORAGE_KEY = 'gitrole_quest_progress_v1';

export interface StageClearRecord {
  stars: 1 | 2 | 3;
  xpEarned: number;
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

export const RANKS: ReadonlyArray<{ level: number; title: string; minXp: number }> = [
  { level: 1, title: 'Git見習い', minXp: 0 },
  { level: 2, title: 'コミット職人', minXp: 100 },
  { level: 3, title: 'ブランチ使い', minXp: 250 },
  { level: 4, title: 'PRコントリビューター', minXp: 450 },
  { level: 5, title: 'コードガーディアン', minXp: 700 },
  { level: 6, title: 'GitRoleマスター', minXp: 950 },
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

/** XPから現在のランク情報（Lv.1〜Lv.6）を算出する */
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

/** ステージクリア記録を反映した新しい進行状況を返す（ベスト★とXPを保持・更新） */
export function recordStageClear(
  progress: PlayerProgress,
  stageId: string,
  xpReward: number,
  hintsUsed: number,
): { next: PlayerProgress; stars: 1 | 2 | 3; isFirstClear: boolean; xpGainedNow: number } {
  const stars = calculateStars(hintsUsed);
  const existing = progress.clearedStages[stageId];
  const isFirstClear = !existing;
  const bestStars = existing ? (Math.max(existing.stars, stars) as 1 | 2 | 3) : stars;
  const xpEarned = Math.max(existing?.xpEarned ?? 0, xpReward);
  const xpGainedNow = isFirstClear ? xpReward : 0;

  return {
    next: {
      ...progress,
      clearedStages: {
        ...progress.clearedStages,
        [stageId]: {
          stars: bestStars,
          xpEarned,
          clearedAt: Date.now(),
        },
      },
    },
    stars,
    isFirstClear,
    xpGainedNow,
  };
}

/** localStorage から進行状況を読み込む */
export function loadProgress(): PlayerProgress {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createEmptyProgress();
    }
    const raw = window.localStorage.getItem(PROGRESS_STORAGE_KEY);
    if (!raw) return createEmptyProgress();
    const parsed = JSON.parse(raw) as Partial<PlayerProgress>;
    return {
      clearedStages: parsed.clearedStages ?? {},
      unlockAll: Boolean(parsed.unlockAll),
    };
  } catch {
    return createEmptyProgress();
  }
}

/** localStorage へ進行状況を保存する */
export function saveProgress(progress: PlayerProgress): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(PROGRESS_STORAGE_KEY, JSON.stringify(progress));
  } catch {
    // 無視
  }
}

/** 進行状況を初期化する */
export function clearProgressStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(PROGRESS_STORAGE_KEY);
  } catch {
    // 無視
  }
}
