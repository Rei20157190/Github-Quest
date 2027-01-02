import type { GitRepoState } from './types.ts';

const REPO_STORAGE_PREFIX = 'gitrole_quest_repo_v1_';

/** リポジトリ状態を localStorage へ保存する */
export function saveRepoStateToStorage(stageId: string, state: GitRepoState): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(`${REPO_STORAGE_PREFIX}${stageId}`, JSON.stringify(state));
  } catch {
    // ストレージ容量超過やプライベートモードでは無音でフォールバック
  }
}

/** localStorage からリポジトリ状態を復元する */
export function loadRepoStateFromStorage(stageId: string): GitRepoState | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(`${REPO_STORAGE_PREFIX}${stageId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GitRepoState;
    if (
      !parsed ||
      typeof parsed !== 'object' ||
      !parsed.commits ||
      !parsed.branches ||
      !parsed.workingDir ||
      !parsed.remote
    ) {
      return null;
    }
    return {
      ...parsed,
      previousBranch: typeof parsed.previousBranch === 'string' ? parsed.previousBranch : null,
      bisectState: parsed.bisectState ?? null,
      tags: parsed.tags ?? {},
      stashes: Array.isArray(parsed.stashes) ? parsed.stashes : [],
      reflog: Array.isArray(parsed.reflog) ? parsed.reflog : [],
      deletedBranches: Array.isArray(parsed.deletedBranches) ? parsed.deletedBranches : [],
      renamedBranches: Array.isArray(parsed.renamedBranches) ? parsed.renamedBranches : [],
      deletedRemoteBranches: Array.isArray(parsed.deletedRemoteBranches)
        ? parsed.deletedRemoteBranches
        : [],
      forcePushedBranches: Array.isArray(parsed.forcePushedBranches)
        ? parsed.forcePushedBranches
        : [],
      bisectFoundHashes: Array.isArray(parsed.bisectFoundHashes) ? parsed.bisectFoundHashes : [],
      cleanedFiles: Array.isArray(parsed.cleanedFiles) ? parsed.cleanedFiles : [],
      stashUsedCount: typeof parsed.stashUsedCount === 'number' ? parsed.stashUsedCount : 0,
      remote: {
        ...parsed.remote,
        tags: parsed.remote.tags ?? {},
        issues: Array.isArray(parsed.remote.issues) ? parsed.remote.issues : [],
        nextIssueNumber:
          typeof parsed.remote.nextIssueNumber === 'number' ? parsed.remote.nextIssueNumber : 1,
      },
    };
  } catch {
    return null;
  }
}

/** 指定ステージの保存済みリポジトリ状態を削除する */
export function clearRepoStateFromStorage(stageId: string): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(`${REPO_STORAGE_PREFIX}${stageId}`);
  } catch {
    // 無視
  }
}

/** すべてのステージのリポジトリ保存状態を削除する */
export function clearAllRepoStatesFromStorage(): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    const keys: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key && key.startsWith(REPO_STORAGE_PREFIX)) {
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
