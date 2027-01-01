import type { GitCommit, GitRepoState } from './types.ts';

/**
 * 決定論的な疑似SHA-1ハッシュ（40桁16進）を生成する。
 * ブラウザ・テスト環境ともに同期実行で再現性高く動作する。
 */
export function generateCommitHash(
  parents: string[],
  message: string,
  tree: Record<string, string>,
  sequence: number,
): string {
  const payload = JSON.stringify({
    parents,
    message,
    sequence,
    files: Object.keys(tree)
      .sort()
      .map((k) => [k, tree[k]]),
  });

  // 5本の独立した32bit FNV-1a変種を連結して40桁の16進文字列を構成
  const seeds = [0x811c9dc5, 0x9e3779b9, 0x85ebca6b, 0xc2b2ae35, 0x27d4eb2f];
  let hex = '';
  for (let s = 0; s < seeds.length; s++) {
    let h = seeds[s] >>> 0;
    for (let i = 0; i < payload.length; i++) {
      h ^= payload.charCodeAt(i) + s * 31;
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    hex += h.toString(16).padStart(8, '0');
  }
  return hex;
}

/** 短縮コミットハッシュ（7文字）を返す */
export function shortHash(hash: string): string {
  return hash.slice(0, 7);
}

/** 現在のHEADが指すコミットハッシュを取得する */
export function getHeadCommitHash(state: GitRepoState): string {
  if (state.head.type === 'detached') {
    return state.head.hash;
  }
  const hash = state.branches[state.head.branch];
  if (!hash) {
    throw new Error(`ブランチ '${state.head.branch}' が見つかりません`);
  }
  return hash;
}

/** 現在のブランチ名を返す（detached HEAD の場合は null） */
export function getCurrentBranch(state: GitRepoState): string | null {
  return state.head.type === 'branch' ? state.head.branch : null;
}

/** HEADコミットのファイルツリーを返す */
export function getHeadTree(state: GitRepoState): Record<string, string> {
  const hash = getHeadCommitHash(state);
  return { ...(state.commits[hash]?.tree ?? {}) };
}

/**
 * ancestorHash が descendantHash の祖先（または同一コミット）かどうかをDAG探索で判定する。
 */
export function isAncestor(
  commits: Record<string, GitCommit>,
  ancestorHash: string,
  descendantHash: string,
): boolean {
  if (ancestorHash === descendantHash) {
    return true;
  }
  const visited = new Set<string>();
  const queue: string[] = [descendantHash];

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (visited.has(current)) {
      continue;
    }
    visited.add(current);
    const commit = commits[current];
    if (!commit) {
      continue;
    }
    for (const parent of commit.parents) {
      if (parent === ancestorHash) {
        return true;
      }
      if (!visited.has(parent)) {
        queue.push(parent);
      }
    }
  }
  return false;
}

/**
 * 指定コミットから到達可能な全祖先コミットと最短距離（BFS距離）を返す。
 */
export function getAncestorDistances(
  commits: Record<string, GitCommit>,
  startHash: string,
): Map<string, number> {
  const dist = new Map<string, number>();
  const queue: Array<{ hash: string; depth: number }> = [{ hash: startHash, depth: 0 }];

  while (queue.length > 0) {
    const { hash, depth } = queue.shift()!;
    if (dist.has(hash)) {
      continue;
    }
    dist.set(hash, depth);
    const commit = commits[hash];
    if (!commit) {
      continue;
    }
    for (const parent of commit.parents) {
      if (!dist.has(parent)) {
        queue.push({ hash: parent, depth: depth + 1 });
      }
    }
  }
  return dist;
}

/**
 * 2つのコミットの共通祖先（Lowest Common Ancestor / Merge Base）を探索する。
 */
export function findMergeBase(
  commits: Record<string, GitCommit>,
  hashA: string,
  hashB: string,
): string | null {
  const distA = getAncestorDistances(commits, hashA);
  const distB = getAncestorDistances(commits, hashB);

  let bestHash: string | null = null;
  let bestScore = Number.POSITIVE_INFINITY;

  for (const [hash, dA] of distA.entries()) {
    const dB = distB.get(hash);
    if (dB !== undefined) {
      const score = dA + dB;
      if (score < bestScore) {
        bestScore = score;
        bestHash = hash;
      }
    }
  }
  return bestHash;
}

/**
 * localHash と remoteHash の間の ahead / behind コミット数を計算する。
 */
export function getAheadBehind(
  commits: Record<string, GitCommit>,
  localHash: string,
  remoteHash: string,
): { ahead: number; behind: number } {
  if (localHash === remoteHash) {
    return { ahead: 0, behind: 0 };
  }
  const localAncestors = getAncestorDistances(commits, localHash);
  const remoteAncestors = getAncestorDistances(commits, remoteHash);

  let ahead = 0;
  for (const hash of localAncestors.keys()) {
    if (!remoteAncestors.has(hash)) {
      ahead++;
    }
  }

  let behind = 0;
  for (const hash of remoteAncestors.keys()) {
    if (!localAncestors.has(hash)) {
      behind++;
    }
  }

  return { ahead, behind };
}

/**
 * 複数の開始コミットから到達可能なコミットを収集し、新しい順（タイムスタンプ降順＋トポロジカル整合）に並べる。
 */
export function collectCommitsSorted(
  commits: Record<string, GitCommit>,
  startHashes: string[],
): GitCommit[] {
  const reachable = new Set<string>();
  const stack = [...startHashes];

  while (stack.length > 0) {
    const hash = stack.pop()!;
    if (reachable.has(hash) || !commits[hash]) {
      continue;
    }
    reachable.add(hash);
    for (const p of commits[hash].parents) {
      stack.push(p);
    }
  }

  // Kahn法ベースのトポロジカルソート（常に子コミットが親コミットより先に来るよう保証しつつ時刻降順）
  const inDegree = new Map<string, number>();
  for (const h of reachable) {
    inDegree.set(h, 0);
  }
  for (const h of reachable) {
    for (const p of commits[h].parents) {
      if (reachable.has(p)) {
        inDegree.set(p, (inDegree.get(p) ?? 0) + 1);
      }
    }
  }

  const ready: string[] = [];
  for (const [h, deg] of inDegree.entries()) {
    if (deg === 0) {
      ready.push(h);
    }
  }

  const result: GitCommit[] = [];
  while (ready.length > 0) {
    ready.sort((a, b) => commits[b].timestamp - commits[a].timestamp);
    const current = ready.shift()!;
    result.push(commits[current]);
    for (const p of commits[current].parents) {
      if (!reachable.has(p)) continue;
      const nextDeg = (inDegree.get(p) ?? 1) - 1;
      inDegree.set(p, nextDeg);
      if (nextDeg === 0) {
        ready.push(p);
      }
    }
  }

  return result;
}
