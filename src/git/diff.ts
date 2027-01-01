import type { DiffHunk, DiffLine, FileChangeKind, FileDiff } from './types.ts';

/**
 * テキストを行配列に分割する（空文字列は0行として扱う）。
 */
export function splitLines(text: string): string[] {
  if (text === '') {
    return [];
  }
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  if (lines.length > 0 && lines[lines.length - 1] === '') {
    lines.pop();
  }
  return lines;
}

/**
 * LCS（最長共通部分列）を用いて2つの文字列の行単位差分を計算する。
 */
export function computeLineDiff(oldText: string, newText: string): DiffLine[] {
  const oldLines = splitLines(oldText);
  const newLines = splitLines(newText);
  const m = oldLines.length;
  const n = newLines.length;

  // DPテーブル構築（学習リポジトリ規模のファイルなら数ミリ秒以下で完了）
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      if (oldLines[i] === newLines[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const result: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < m && j < n) {
    if (oldLines[i] === newLines[j]) {
      result.push({
        type: 'context',
        oldLine: i + 1,
        newLine: j + 1,
        content: oldLines[i],
      });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      result.push({
        type: 'del',
        oldLine: i + 1,
        newLine: null,
        content: oldLines[i],
      });
      i++;
    } else {
      result.push({
        type: 'add',
        oldLine: null,
        newLine: j + 1,
        content: newLines[j],
      });
      j++;
    }
  }

  while (i < m) {
    result.push({
      type: 'del',
      oldLine: i + 1,
      newLine: null,
      content: oldLines[i],
    });
    i++;
  }

  while (j < n) {
    result.push({
      type: 'add',
      oldLine: null,
      newLine: j + 1,
      content: newLines[j],
    });
    j++;
  }

  return result;
}

/**
 * 行差分をUnified Diffのハンク（前後コンテキスト付き）にまとめる。
 */
export function computeFileDiff(
  filePath: string,
  oldText: string | undefined,
  newText: string | undefined,
  contextLines = 3,
): FileDiff | null {
  if (oldText === newText) {
    return null;
  }

  let status: FileChangeKind = 'modified';
  if (oldText === undefined && newText !== undefined) {
    status = 'added';
  } else if (oldText !== undefined && newText === undefined) {
    status = 'deleted';
  }

  const allLines = computeLineDiff(oldText ?? '', newText ?? '');
  let additions = 0;
  let deletions = 0;
  for (const line of allLines) {
    if (line.type === 'add') additions++;
    if (line.type === 'del') deletions++;
  }

  // 変更行のインデックスを特定し、前後コンテキストを含む区間へマージする
  const changedIndices: number[] = [];
  allLines.forEach((line, idx) => {
    if (line.type !== 'context') {
      changedIndices.push(idx);
    }
  });

  const hunks: DiffHunk[] = [];
  if (changedIndices.length === 0) {
    return {
      filePath,
      status,
      additions,
      deletions,
      hunks,
    };
  }

  const ranges: Array<{ start: number; end: number }> = [];
  for (const idx of changedIndices) {
    const start = Math.max(0, idx - contextLines);
    const end = Math.min(allLines.length - 1, idx + contextLines);
    const prev = ranges[ranges.length - 1];
    if (prev && start <= prev.end + 1) {
      prev.end = Math.max(prev.end, end);
    } else {
      ranges.push({ start, end });
    }
  }

  for (const range of ranges) {
    const slice = allLines.slice(range.start, range.end + 1);
    const oldNums = slice.map((l) => l.oldLine).filter((n): n is number => n !== null);
    const newNums = slice.map((l) => l.newLine).filter((n): n is number => n !== null);

    const oldStart = oldNums.length > 0 ? oldNums[0] : 0;
    const oldCount = oldNums.length;
    const newStart = newNums.length > 0 ? newNums[0] : 0;
    const newCount = newNums.length;

    hunks.push({
      oldStart,
      oldCount,
      newStart,
      newCount,
      header: `@@ -${oldStart},${oldCount} +${newStart},${newCount} @@`,
      lines: slice,
    });
  }

  return {
    filePath,
    status,
    additions,
    deletions,
    hunks,
  };
}

/**
 * 2つのファイルツリー間の全ファイルDiffを算出する。
 */
export function diffTrees(
  baseTree: Record<string, string>,
  targetTree: Record<string, string>,
): FileDiff[] {
  const allPaths = Array.from(
    new Set([...Object.keys(baseTree), ...Object.keys(targetTree)]),
  ).sort();

  const diffs: FileDiff[] = [];
  for (const path of allPaths) {
    const diff = computeFileDiff(path, baseTree[path], targetTree[path]);
    if (diff) {
      diffs.push(diff);
    }
  }
  return diffs;
}

/**
 * テキスト内にGitのコンフリクトマーカーが残っているか判定する。
 */
export function hasConflictMarkers(content: string): boolean {
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  return lines.some(
    (line) =>
      line.startsWith('<<<<<<<') ||
      line.trim() === '=======' ||
      line.startsWith('>>>>>>>'),
  );
}

/**
 * 簡易チャンク型の3-wayマージ（base / ours / theirs）。
 * 同じ行または隣接範囲を双方が異なる内容に変更した場合にGit標準のコンフリクトマーカーを挿入する。
 */
export function threeWayMergeText(
  baseText: string,
  oursText: string,
  theirsText: string,
  oursLabel = 'HEAD',
  theirsLabel = 'origin/main',
): { merged: string; hasConflict: boolean } {
  if (oursText === theirsText) {
    return { merged: oursText, hasConflict: false };
  }
  if (oursText === baseText) {
    return { merged: theirsText, hasConflict: false };
  }
  if (theirsText === baseText) {
    return { merged: oursText, hasConflict: false };
  }

  const baseLines = splitLines(baseText);
  const oursLines = splitLines(oursText);
  const theirsLines = splitLines(theirsText);

  // baseに対するours・theirsそれぞれの変更区間（edits）を抽出する
  interface EditRegion {
    baseStart: number;
    baseEnd: number;
    replacement: string[];
  }

  const extractRegions = (base: string[], target: string[]): EditRegion[] => {
    const diff = computeLineDiff(base.join('\n'), target.join('\n'));
    const regions: EditRegion[] = [];
    let baseCursor = 0;
    let current: EditRegion | null = null;

    for (const line of diff) {
      if (line.type === 'context') {
        if (current) {
          regions.push(current);
          current = null;
        }
        baseCursor++;
      } else if (line.type === 'del') {
        if (!current) {
          current = { baseStart: baseCursor, baseEnd: baseCursor + 1, replacement: [] };
        } else {
          current.baseEnd = baseCursor + 1;
        }
        baseCursor++;
      } else {
        if (!current) {
          current = { baseStart: baseCursor, baseEnd: baseCursor, replacement: [line.content] };
        } else {
          current.replacement.push(line.content);
        }
      }
    }
    if (current) {
      regions.push(current);
    }
    return regions;
  };

  const oursEdits = extractRegions(baseLines, oursLines);
  const theirsEdits = extractRegions(baseLines, theirsLines);

  const output: string[] = [];
  let hasConflict = false;
  let basePos = 0;
  let oi = 0;
  let ti = 0;

  const overlaps = (a: EditRegion, b: EditRegion): boolean => {
    if (a.baseStart === a.baseEnd && b.baseStart === b.baseEnd) {
      return a.baseStart === b.baseStart;
    }
    return a.baseStart < b.baseEnd && b.baseStart < a.baseEnd;
  };

  while (oi < oursEdits.length || ti < theirsEdits.length) {
    const o = oursEdits[oi];
    const t = theirsEdits[ti];

    if (o && (!t || (o.baseEnd <= t.baseStart && !overlaps(o, t)))) {
      while (basePos < o.baseStart) {
        output.push(baseLines[basePos++]);
      }
      output.push(...o.replacement);
      basePos = o.baseEnd;
      oi++;
      continue;
    }

    if (t && (!o || (t.baseEnd <= o.baseStart && !overlaps(o, t)))) {
      while (basePos < t.baseStart) {
        output.push(baseLines[basePos++]);
      }
      output.push(...t.replacement);
      basePos = t.baseEnd;
      ti++;
      continue;
    }

    // 競合区間をまとめて統合
    const start = Math.min(o.baseStart, t.baseStart);
    let end = Math.max(o.baseEnd, t.baseEnd);
    const groupO: EditRegion[] = [o];
    const groupT: EditRegion[] = [t];
    oi++;
    ti++;

    let expanded = true;
    while (expanded) {
      expanded = false;
      if (oi < oursEdits.length && oursEdits[oi].baseStart <= end) {
        end = Math.max(end, oursEdits[oi].baseEnd);
        groupO.push(oursEdits[oi++]);
        expanded = true;
      }
      if (ti < theirsEdits.length && theirsEdits[ti].baseStart <= end) {
        end = Math.max(end, theirsEdits[ti].baseEnd);
        groupT.push(theirsEdits[ti++]);
        expanded = true;
      }
    }

    while (basePos < start) {
      output.push(baseLines[basePos++]);
    }

    // start..end に対する ours / theirs の最終テキストを再構成
    const rebuildSide = (edits: EditRegion[]): string[] => {
      const side: string[] = [];
      let cur = start;
      for (const e of edits) {
        while (cur < e.baseStart) {
          side.push(baseLines[cur++]);
        }
        side.push(...e.replacement);
        cur = e.baseEnd;
      }
      while (cur < end) {
        side.push(baseLines[cur++]);
      }
      return side;
    };

    const oursBlock = rebuildSide(groupO);
    const theirsBlock = rebuildSide(groupT);

    if (oursBlock.join('\n') === theirsBlock.join('\n')) {
      output.push(...oursBlock);
    } else {
      hasConflict = true;
      output.push(`<<<<<<< ${oursLabel}`);
      output.push(...oursBlock);
      output.push('=======');
      output.push(...theirsBlock);
      output.push(`>>>>>>> ${theirsLabel}`);
    }
    basePos = end;
  }

  while (basePos < baseLines.length) {
    output.push(baseLines[basePos++]);
  }

  const trailingNewline =
    oursText.endsWith('\n') || theirsText.endsWith('\n') || baseText.endsWith('\n');
  return {
    merged: output.join('\n') + (output.length > 0 && trailingNewline ? '\n' : ''),
    hasConflict,
  };
}
