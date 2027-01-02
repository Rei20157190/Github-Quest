import { useMemo, useState } from 'react';
import {
  Bug,
  Check,
  CloudDownload,
  Copy,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  Search,
  Tag,
  Terminal,
  X,
} from 'lucide-react';
import {
  collectCommitsSorted,
  getCommitDiff,
  getCurrentBranch,
  getHeadCommitHash,
  shortHash,
  type GitCommit,
  type GitRepoState,
} from '../git/index.ts';
import { UnifiedDiffViewer } from './UnifiedDiffViewer.tsx';

interface CommitsTabProps {
  repoState: GitRepoState;
  /** コミットSHAやコマンドをターミナル入力欄へ差し込むコールバック */
  onInsertTerminalText?: (text: string, mode?: 'append' | 'replace') => void;
  /** Bisect ボタンなどから直接コマンドを実行するコールバック */
  onExecuteCommand?: (command: string) => void;
}

const LANE_COLORS = ['#58a6ff', '#3fb950', '#f0883e', '#39c5cf', '#f78166', '#e3b341'];
const ROW_HEIGHT = 54;
const LANE_WIDTH = 22;
const GRAPH_LEFT_PAD = 16;

interface GraphNodeLayout {
  commit: GitCommit;
  row: number;
  lane: number;
  color: string;
}

interface RefTag {
  label: string;
  kind: 'head' | 'local' | 'remote-tracking' | 'remote-unfetched' | 'tag' | 'bisect-bad' | 'bisect-good';
}

/**
 * DAGコミット群にレーン（X列）とエッジ曲線を割り当てるレイアウト計算。
 */
function buildCommitGraphLayout(commits: GitCommit[]): {
  nodes: GraphNodeLayout[];
  nodeByHash: Map<string, GraphNodeLayout>;
  laneCount: number;
} {
  const activeLanes: Array<string | null> = [];
  const nodes: GraphNodeLayout[] = [];
  const nodeByHash = new Map<string, GraphNodeLayout>();
  let maxLane = 0;

  for (let row = 0; row < commits.length; row++) {
    const commit = commits[row];
    let lane = activeLanes.findIndex((expected) => expected === commit.hash);

    if (lane === -1) {
      const freeLane = activeLanes.findIndex((expected) => expected === null);
      if (freeLane !== -1) {
        lane = freeLane;
      } else {
        lane = activeLanes.length;
        activeLanes.push(null);
      }
    }

    for (let l = 0; l < activeLanes.length; l++) {
      if (l !== lane && activeLanes[l] === commit.hash) {
        activeLanes[l] = null;
      }
    }

    maxLane = Math.max(maxLane, lane);
    const color = LANE_COLORS[lane % LANE_COLORS.length];
    const layout: GraphNodeLayout = { commit, row, lane, color };
    nodes.push(layout);
    nodeByHash.set(commit.hash, layout);

    const firstParent = commit.parents[0] ?? null;
    activeLanes[lane] = firstParent;

    for (let pIdx = 1; pIdx < commit.parents.length; pIdx++) {
      const parentHash = commit.parents[pIdx];
      const alreadyTracked = activeLanes.includes(parentHash);
      if (!alreadyTracked) {
        const free = activeLanes.findIndex((v) => v === null);
        if (free !== -1) {
          activeLanes[free] = parentHash;
          maxLane = Math.max(maxLane, free);
        } else {
          activeLanes.push(parentHash);
          maxLane = Math.max(maxLane, activeLanes.length - 1);
        }
      }
    }
  }

  return { nodes, nodeByHash, laneCount: maxLane + 1 };
}

/** GitHub の Commits タブ（リアルタイムSVG履歴グラフ + Bisect可視化 + 検索 + 1クリックSHA入力 + 差分展開） */
export function CommitsTab({
  repoState,
  onInsertTerminalText,
  onExecuteCommand,
}: CommitsTabProps) {
  const [selectedHash, setSelectedHash] = useState<string | null>(null);
  const [copiedHash, setCopiedHash] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');

  const currentBranch = getCurrentBranch(repoState);
  const headHash = getHeadCommitHash(repoState);
  const bisect = repoState.bisectState;

  const mergedCommits = useMemo(
    () => ({ ...repoState.remote.commits, ...repoState.commits }),
    [repoState.commits, repoState.remote.commits],
  );

  const unfetchedRemoteBranches = useMemo(() => {
    const list: string[] = [];
    for (const [b, rHash] of Object.entries(repoState.remote.branches)) {
      if (repoState.remoteTracking[b] !== rHash) {
        list.push(b);
      }
    }
    return list;
  }, [repoState.remote.branches, repoState.remoteTracking]);

  const sortedCommits = useMemo(() => {
    const tips = [
      headHash,
      ...Object.values(repoState.branches),
      ...Object.values(repoState.remoteTracking),
      ...Object.values(repoState.remote.branches),
    ];
    return collectCommitsSorted(mergedCommits, tips);
  }, [mergedCommits, headHash, repoState.branches, repoState.remoteTracking, repoState.remote.branches]);

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const filteredCommits = useMemo(() => {
    if (!trimmedQuery) return sortedCommits;
    return sortedCommits.filter(
      (c) =>
        c.message.toLowerCase().includes(trimmedQuery) ||
        c.author.toLowerCase().includes(trimmedQuery) ||
        c.hash.toLowerCase().startsWith(trimmedQuery),
    );
  }, [sortedCommits, trimmedQuery]);

  const { nodes, nodeByHash, laneCount } = useMemo(
    () => buildCommitGraphLayout(filteredCommits),
    [filteredCommits],
  );

  const refsByHash = useMemo(() => {
    const map = new Map<string, RefTag[]>();
    const push = (hash: string, tag: RefTag) => {
      const list = map.get(hash) ?? [];
      list.push(tag);
      map.set(hash, list);
    };

    if (currentBranch) {
      push(headHash, { label: `HEAD -> ${currentBranch}`, kind: 'head' });
    } else {
      push(headHash, { label: 'HEAD (detached)', kind: 'head' });
    }

    for (const [b, h] of Object.entries(repoState.branches).sort()) {
      if (b === currentBranch) continue;
      push(h, { label: b, kind: 'local' });
    }

    const remoteBranchNames = Array.from(
      new Set([
        ...Object.keys(repoState.remoteTracking),
        ...Object.keys(repoState.remote.branches),
      ]),
    ).sort();

    for (const b of remoteBranchNames) {
      const trackingHash = repoState.remoteTracking[b];
      const actualRemoteHash = repoState.remote.branches[b];
      if (trackingHash) {
        push(trackingHash, { label: `origin/${b}`, kind: 'remote-tracking' });
      }
      if (actualRemoteHash && actualRemoteHash !== trackingHash) {
        push(actualRemoteHash, {
          label: `origin/${b} (リモート最新)`,
          kind: 'remote-unfetched',
        });
      }
    }

    const allTagNames = Array.from(
      new Set([...Object.keys(repoState.tags), ...Object.keys(repoState.remote.tags)]),
    ).sort();
    for (const t of allTagNames) {
      const localH = repoState.tags[t];
      const remoteH = repoState.remote.tags[t];
      if (localH && remoteH && localH === remoteH) {
        push(localH, { label: `${t} (公開済)`, kind: 'tag' });
      } else {
        if (localH) push(localH, { label: t, kind: 'tag' });
        if (remoteH) push(remoteH, { label: `origin:${t}`, kind: 'tag' });
      }
    }

    if (bisect?.badHash) {
      push(bisect.badHash, { label: 'bisect/bad', kind: 'bisect-bad' });
    }
    if (bisect) {
      for (const gh of bisect.goodHashes) {
        push(gh, { label: 'bisect/good', kind: 'bisect-good' });
      }
    }

    return map;
  }, [
    currentBranch,
    headHash,
    repoState.branches,
    repoState.remoteTracking,
    repoState.remote.branches,
    repoState.tags,
    repoState.remote.tags,
    bisect,
  ]);

  const activeCommitHash = selectedHash && mergedCommits[selectedHash] ? selectedHash : headHash;
  const activeCommit = mergedCommits[activeCommitHash];
  const activeCommitDiffs = useMemo(
    () => (activeCommitHash ? getCommitDiff(repoState, activeCommitHash) : []),
    [repoState, activeCommitHash],
  );

  const handleInsertSha = (hash: string) => {
    const short = shortHash(hash);
    if (onInsertTerminalText) {
      onInsertTerminalText(short, 'append');
    }
    setCopiedHash(hash);
    window.setTimeout(() => {
      setCopiedHash((cur) => (cur === hash ? null : cur));
    }, 1500);
  };

  const svgWidth = GRAPH_LEFT_PAD * 2 + Math.max(1, laneCount) * LANE_WIDTH;
  const svgHeight = Math.max(ROW_HEIGHT, nodes.length * ROW_HEIGHT);

  return (
    <div className="space-y-4">
      {/* git bisect 二分探索ライブコントロールバー */}
      {bisect && (
        <div
          id="commits-bisect-banner"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#d29922]/50 bg-[#d29922]/15 px-3.5 py-2.5 text-xs"
        >
          <div className="flex items-start gap-2">
            <Bug className="mt-0.5 h-4 w-4 shrink-0 text-[#f2cc60]" />
            <div>
              <div className="font-bold text-[#f2cc60]">
                {bisect.foundBadHash
                  ? `🎯 原因コミットを特定しました: ${shortHash(bisect.foundBadHash)}`
                  : `BISECT 二分探索中（候補残り ${Math.max(0, bisect.candidates.length)} コミット）`}
              </div>
              <div className="text-[11px] text-[#e6edf3]">
                現在チェックアウト中: <code className="font-mono text-[#79c0ff]">{shortHash(headHash)}</code>{' '}
                — {mergedCommits[headHash]?.message}
              </div>
            </div>
          </div>
          {onExecuteCommand && (
            <div className="flex flex-wrap items-center gap-1.5">
              {!bisect.foundBadHash && (
                <>
                  <button
                    type="button"
                    onClick={() => onExecuteCommand('git bisect good')}
                    className="rounded border border-[#3fb950]/50 bg-[#238636]/25 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#56d364] hover:bg-[#238636]/40 transition-colors"
                  >
                    bisect good
                  </button>
                  <button
                    type="button"
                    onClick={() => onExecuteCommand('git bisect bad')}
                    className="rounded border border-[#f85149]/50 bg-[#da3633]/25 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#ff7b72] hover:bg-[#da3633]/40 transition-colors"
                  >
                    bisect bad
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={() => onExecuteCommand('git bisect reset')}
                className="rounded border border-[#30363d] bg-[#21262d] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#e6edf3] hover:bg-[#30363d] transition-colors"
              >
                bisect reset
              </button>
            </div>
          )}
        </div>
      )}

      {/* リモート未取得通知 */}
      {unfetchedRemoteBranches.length > 0 && (
        <div className="flex items-start gap-2.5 rounded-lg border border-[#d29922]/40 bg-[#d29922]/10 px-3.5 py-2.5 text-xs text-[#e3b341]">
          <CloudDownload className="h-4 w-4 shrink-0 mt-0.5" />
          <div>
            リモート（origin）にローカル未取得の更新があります（
            <code className="font-mono">{unfetchedRemoteBranches.join(', ')}</code>）。
            <code className="ml-1 rounded bg-[#0d1117] px-1.5 py-0.5 text-[#79c0ff]">
              git fetch
            </code>{' '}
            または{' '}
            <code className="rounded bg-[#0d1117] px-1.5 py-0.5 text-[#79c0ff]">
              git pull origin main
            </code>{' '}
            でローカルへ取り込めます。
          </div>
        </div>
      )}

      {/* コミットDAGグラフ本体 */}
      <div className="overflow-hidden rounded-lg border border-[#30363d] bg-[#161b22]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#30363d] px-3.5 py-2 text-xs">
          <div className="flex flex-wrap items-center gap-2 font-semibold text-[#e6edf3]">
            <GitCommitHorizontal className="h-4 w-4 text-[#58a6ff]" />
            <span>
              リアルタイム履歴グラフ（{nodes.length}
              {trimmedQuery ? `/${sortedCommits.length}` : ''} コミット）
            </span>
            {repoState.reflog.length > 0 && (
              <span className="rounded-full border border-[#30363d] bg-[#0d1117] px-2 py-0.2 font-mono text-[10px] font-normal text-[#8b949e]">
                reflog {repoState.reflog.length}件
              </span>
            )}
          </div>

          {/* コミット検索フィルタ */}
          <div className="relative w-full sm:w-52">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-[#8b949e]" />
            <input
              id="commits-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="メッセージ / 作成者 / SHA検索"
              className="w-full rounded-md border border-[#30363d] bg-[#0d1117] py-1 pl-7 pr-6 text-[11px] text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="コミット検索をクリア"
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-[#8b949e] hover:text-[#e6edf3]"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>

        <div className="relative overflow-x-auto">
          {nodes.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-[#8b949e]">
              条件に一致するコミットが見つかりませんでした。
            </div>
          ) : (
            <div className="flex min-w-[460px]">
              {/* 左列: SVG DAGグラフ */}
              <svg
                width={svgWidth}
                height={svgHeight}
                className="shrink-0 select-none bg-[#0d1117]/60 border-r border-[#21262d]"
                aria-label="コミット履歴グラフ"
              >
                {/* 親子間の曲線エッジ */}
                {nodes.map((node) => {
                  const x1 = GRAPH_LEFT_PAD + node.lane * LANE_WIDTH;
                  const y1 = node.row * ROW_HEIGHT + ROW_HEIGHT / 2;

                  return node.commit.parents.map((pHash, pIdx) => {
                    const parentNode = nodeByHash.get(pHash);
                    if (!parentNode) return null;
                    const x2 = GRAPH_LEFT_PAD + parentNode.lane * LANE_WIDTH;
                    const y2 = parentNode.row * ROW_HEIGHT + ROW_HEIGHT / 2;
                    const strokeColor = pIdx === 0 ? node.color : parentNode.color;
                    const midY = (y1 + y2) / 2;

                    const pathD =
                      x1 === x2
                        ? `M ${x1} ${y1} L ${x2} ${y2}`
                        : `M ${x1} ${y1} C ${x1} ${midY}, ${x2} ${midY}, ${x2} ${y2}`;

                    return (
                      <path
                        key={`${node.commit.hash}-${pHash}`}
                        d={pathD}
                        fill="none"
                        stroke={strokeColor}
                        strokeWidth={2.2}
                        strokeOpacity={0.85}
                      />
                    );
                  });
                })}

                {/* コミットノード円 */}
                {nodes.map((node) => {
                  const cx = GRAPH_LEFT_PAD + node.lane * LANE_WIDTH;
                  const cy = node.row * ROW_HEIGHT + ROW_HEIGHT / 2;
                  const isHead = node.commit.hash === headHash;
                  const isMerge = node.commit.parents.length > 1;
                  const isSelected = node.commit.hash === activeCommitHash;

                  return (
                    <g key={node.commit.hash}>
                      {isHead && (
                        <circle
                          cx={cx}
                          cy={cy}
                          r={9}
                          fill="none"
                          stroke="#3fb950"
                          strokeWidth={1.5}
                          strokeOpacity={0.75}
                        />
                      )}
                      <circle
                        cx={cx}
                        cy={cy}
                        r={isMerge ? 5.5 : 4.5}
                        fill={isSelected ? '#e6edf3' : node.color}
                        stroke="#0d1117"
                        strokeWidth={2}
                      />
                    </g>
                  );
                })}
              </svg>

              {/* 右列: コミット行一覧 */}
              <div className="flex-1 divide-y divide-[#21262d]">
                {nodes.map(({ commit }) => {
                  const refs = refsByHash.get(commit.hash) ?? [];
                  const isSelected = commit.hash === activeCommitHash;
                  const isMerge = commit.parents.length > 1;
                  const justInserted = copiedHash === commit.hash;
                  const isBisectCandidate = Boolean(
                    bisect && !bisect.foundBadHash && bisect.candidates.includes(commit.hash),
                  );

                  return (
                    <div
                      key={commit.hash}
                      style={{ height: `${ROW_HEIGHT}px` }}
                      className={`flex w-full items-center justify-between gap-2 px-3.5 transition-colors ${
                        isSelected
                          ? 'bg-[#1f6feb]/15'
                          : isBisectCandidate
                            ? 'bg-[#d29922]/6 hover:bg-[#1c2128]'
                            : 'hover:bg-[#1c2128]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedHash(commit.hash)}
                        className="min-w-0 flex-1 space-y-1 text-left"
                      >
                        <div className="flex items-center gap-1.5 overflow-hidden">
                          {isMerge && (
                            <GitMerge className="h-3.5 w-3.5 shrink-0 text-[#58a6ff]" />
                          )}
                          <span className="truncate text-xs font-semibold text-[#e6edf3]">
                            {commit.message}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] text-[#8b949e]">{commit.author}</span>
                          {refs.map((tag) => {
                            const cls =
                              tag.kind === 'head'
                                ? 'border-[#3fb950]/60 bg-[#238636]/25 text-[#56d364]'
                                : tag.kind === 'local'
                                  ? 'border-[#388bfd]/50 bg-[#1f6feb]/20 text-[#79c0ff]'
                                  : tag.kind === 'tag'
                                    ? 'border-[#e3b341]/60 bg-[#d29922]/20 text-[#f2cc60]'
                                    : tag.kind === 'bisect-bad'
                                      ? 'border-[#f85149]/60 bg-[#da3633]/25 text-[#ff7b72]'
                                      : tag.kind === 'bisect-good'
                                        ? 'border-[#3fb950]/60 bg-[#238636]/25 text-[#56d364]'
                                        : tag.kind === 'remote-unfetched'
                                          ? 'border-[#f85149]/50 bg-[#da3633]/20 text-[#ff7b72]'
                                          : 'border-[#f0883e]/50 bg-[#f0883e]/15 text-[#f0883e]';
                            return (
                              <span
                                key={tag.label}
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.2 font-mono text-[10px] font-semibold ${cls}`}
                              >
                                {tag.kind === 'tag' ? (
                                  <Tag className="h-2.5 w-2.5" />
                                ) : tag.kind === 'bisect-bad' || tag.kind === 'bisect-good' ? (
                                  <Bug className="h-2.5 w-2.5" />
                                ) : (
                                  <GitBranch className="h-2.5 w-2.5" />
                                )}
                                {tag.label}
                              </span>
                            );
                          })}
                        </div>
                      </button>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => handleInsertSha(commit.hash)}
                          title="このコミットSHAをターミナル入力欄へ差し込む"
                          className="inline-flex items-center gap-1 rounded border border-[#30363d] bg-[#0d1117] px-2 py-0.5 font-mono text-[11px] text-[#79c0ff] hover:border-[#58a6ff] hover:bg-[#1f6feb]/15 transition-colors"
                        >
                          <span>{shortHash(commit.hash)}</span>
                          {justInserted ? (
                            <Check className="h-3 w-3 text-[#3fb950]" />
                          ) : (
                            <Copy className="h-2.5 w-2.5 opacity-70" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 選択中コミットの差分ビューア + ワンクリックコマンド差し込み */}
      {activeCommit && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#8b949e]">
            <span>
              選択コミット:{' '}
              <code className="font-mono text-[#79c0ff]">{shortHash(activeCommit.hash)}</code>{' '}
              <strong className="text-[#e6edf3]">{activeCommit.message}</strong>
            </span>
            <span>作成者: {activeCommit.author}</span>
          </div>

          {onInsertTerminalText && (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="inline-flex items-center gap-1 text-[#8b949e]">
                <Terminal className="h-3 w-3" />
                ターミナルへ入力:
              </span>
              <button
                type="button"
                onClick={() =>
                  onInsertTerminalText(`git show ${shortHash(activeCommit.hash)}`, 'replace')
                }
                className="rounded border border-[#30363d] bg-[#161b22] px-2 py-0.5 font-mono text-[#79c0ff] hover:border-[#58a6ff] transition-colors"
              >
                git show {shortHash(activeCommit.hash)}
              </button>
              <button
                type="button"
                onClick={() =>
                  onInsertTerminalText(
                    `git cherry-pick ${shortHash(activeCommit.hash)}`,
                    'replace',
                  )
                }
                className="rounded border border-[#30363d] bg-[#161b22] px-2 py-0.5 font-mono text-[#56d364] hover:border-[#3fb950] transition-colors"
              >
                git cherry-pick {shortHash(activeCommit.hash)}
              </button>
              <button
                type="button"
                onClick={() =>
                  onInsertTerminalText(`git revert ${shortHash(activeCommit.hash)}`, 'replace')
                }
                className="rounded border border-[#30363d] bg-[#161b22] px-2 py-0.5 font-mono text-[#f0883e] hover:border-[#f0883e] transition-colors"
              >
                git revert {shortHash(activeCommit.hash)}
              </button>
            </div>
          )}

          <UnifiedDiffViewer
            diffs={activeCommitDiffs}
            emptyMessage="このコミットにファイル変更差分はありません。"
          />
        </div>
      )}
    </div>
  );
}
