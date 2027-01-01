import type { StageRuntimeFlags } from './stages.ts';

const RUNTIME_STORAGE_PREFIX = 'gitrole_quest_runtime_v1_';

export interface SavedStageSessionMeta {
  runtime: StageRuntimeFlags;
  hintsUsed: number;
  revealedHints: number;
  commandsCount?: number;
}

/** ステージごとのランタイム状態（Bot発火済フラグ・ヒント使用数）を保存する */
export function saveStageSessionMeta(stageId: string, meta: SavedStageSessionMeta): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`${RUNTIME_STORAGE_PREFIX}${stageId}`, JSON.stringify(meta));
  } catch {
    // 無視
  }
}

/** ステージごとのランタイム状態を復元する */
export function loadStageSessionMeta(stageId: string): SavedStageSessionMeta | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${RUNTIME_STORAGE_PREFIX}${stageId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedStageSessionMeta>;
    return {
      runtime: parsed.runtime ?? {},
      hintsUsed: typeof parsed.hintsUsed === 'number' ? parsed.hintsUsed : 0,
      revealedHints: typeof parsed.revealedHints === 'number' ? parsed.revealedHints : 0,
      commandsCount: typeof parsed.commandsCount === 'number' ? parsed.commandsCount : 0,
    };
  } catch {
    return null;
  }
}

/** 指定ステージのランタイム保存状態を削除する */
export function clearStageSessionMeta(stageId: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(`${RUNTIME_STORAGE_PREFIX}${stageId}`);
  } catch {
    // 無視
  }
}

/** すべてのステージのランタイム保存状態を削除する */
export function clearAllStageSessionMeta(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(RUNTIME_STORAGE_PREFIX)) {
        keys.push(key);
      }
    }
    for (const key of keys) {
      window.localStorage.removeItem(key);
    }
  } catch {
    // 無視
  }
}
