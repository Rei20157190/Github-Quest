import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  FileDiff as FileDiffIcon,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  Lock,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  ShieldAlert,
  XCircle,
} from 'lucide-react';
import {
  checkPullRequestMergeable,
  diffTrees,
  findMergeBase,
  getPullRequestCommits,
  getPullRequestDiff,
  shortHash,
  type GitRepoState,
  type PullRequest,
} from '../git/index.ts';
import { getRolePermissions, type PlayerRole } from '../game/roles.ts';
import { RichInlineText } from './RichInlineText.tsx';
import { UnifiedDiffViewer } from './UnifiedDiffViewer.tsx';

export type MergeStrategy = 'merge' | 'squash';

interface PullRequestsTabProps {
  repoState: GitRepoState;
  role: PlayerRole;
  /** PR詳細画面で選択中のPR番号（外部からも制御可能） */
  selectedPrNumber: number | null;
  onSelectPr: (prNumber: number | null) => void;
  onCreatePr: (params: {
    title: string;
    description: string;
    baseBranch: string;
    headBranch: string;
  }) => { ok: boolean; error?: string; prNumber?: number };
  onMergePr: (prNumber: number, strategy?: MergeStrategy) => { ok: boolean; error?: string };
  onClosePr?: (prNumber: number) => { ok: boolean; error?: string };
  onReopenPr?: (prNumber: number) => { ok: boolean; error?: string };
  onRequestChanges: (prNumber: number, comment: string) => { ok: boolean; error?: string };
  onCommentPr: (prNumber: number, comment: string) => { ok: boolean; error?: string };
}

/** GitHub の Pull requests タブ（一覧・新規PR作成・Conversation / Files changed 詳細・Squashマージ選択） */
export function PullRequestsTab({
  repoState,
  role,
  selectedPrNumber,
  onSelectPr,
  onCreatePr,
  onMergePr,
  onClosePr,
  onReopenPr,
  onRequestChanges,
  onCommentPr,
}: PullRequestsTabProps) {
  const [filterStatus, setFilterStatus] = useState<'open' | 'merged' | 'closed'>('open');
  const [isCreating, setIsCreating] = useState(false);
  const [detailSubTab, setDetailSubTab] = useState<'conversation' | 'files'>('conversation');
  const [mergeStrategy, setMergeStrategy] = useState<MergeStrategy>('merge');

  // 新規PRフォーム状態
  const remoteBranches = useMemo(
    () => Object.keys(repoState.remote.branches).sort(),
    [repoState.remote.branches],
  );
  const defaultHeadCandidate = useMemo(
    () => remoteBranches.find((b) => b !== repoState.defaultBranch) ?? '',
    [remoteBranches, repoState.defaultBranch],
  );
  const [baseBranch, setBaseBranch] = useState(repoState.defaultBranch);
  const [headBranch, setHeadBranch] = useState(defaultHeadCandidate);
  const [prTitle, setPrTitle] = useState('');
  const [prDescription, setPrDescription] = useState('');
  const [createError, setCreateError] = useState<string | null>(null);

  // レビュー・マージ操作フィードバック
  const [actionError, setActionError] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewText, setReviewText] = useState('');
  const [commentText, setCommentText] = useState('');

  const permissions = getRolePermissions(role);
  const prs = repoState.remote.pullRequests;
  const openCount = prs.filter((p) => p.status === 'open').length;
  const mergedCount = prs.filter((p) => p.status === 'merged').length;
  const closedCount = prs.filter((p) => p.status === 'closed').length;

  const selectedPr: PullRequest | undefined =
    selectedPrNumber !== null ? prs.find((p) => p.number === selectedPrNumber) : undefined;

  // 新規PR画面の比較プレビューDiff
  const previewDiffs = useMemo(() => {
    if (!isCreating || !baseBranch || !headBranch || baseBranch === headBranch) {
      return [];
    }
    const baseHash = repoState.remote.branches[baseBranch];
    const headHash = repoState.remote.branches[headBranch];
    if (!baseHash || !headHash) return [];
    const mergeBaseHash = findMergeBase(repoState.remote.commits, baseHash, headHash);
    const baseTree = mergeBaseHash
      ? repoState.remote.commits[mergeBaseHash]?.tree ?? {}
      : repoState.remote.commits[baseHash]?.tree ?? {};
    const headTree = repoState.remote.commits[headHash]?.tree ?? {};
    return diffTrees(baseTree, headTree);
  }, [isCreating, baseBranch, headBranch, repoState.remote]);

  const openNewPrScreen = () => {
    const candidate = remoteBranches.find((b) => b !== repoState.defaultBranch) ?? '';
    setBaseBranch(repoState.defaultBranch);
    setHeadBranch(candidate);
    if (candidate) {
      const tipHash = repoState.remote.branches[candidate];
      const tipCommit = tipHash ? repoState.remote.commits[tipHash] : undefined;
      setPrTitle(tipCommit?.message ?? '');
    } else {
      setPrTitle('');
    }
    setPrDescription('');
    setCreateError(null);
    onSelectPr(null);
    setIsCreating(true);
  };

  const handleSubmitNewPr = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const res = onCreatePr({
      title: prTitle,
      description: prDescription,
      baseBranch,
      headBranch,
    });
    if (!res.ok) {
      setCreateError(res.error ?? 'PRの作成に失敗しました。');
      return;
    }
    setIsCreating(false);
    setDetailSubTab('conversation');
    setActionError(null);
    if (res.prNumber !== undefined) {
      onSelectPr(res.prNumber);
    }
  };

  /* ------------------------------------------------------------------------
   * 1. New Pull Request 作成画面
   * ------------------------------------------------------------------------ */
  if (isCreating) {
    const selectableHeads = remoteBranches.filter((b) => b !== baseBranch);
    const effectiveHead = selectableHeads.includes(headBranch)
      ? headBranch
      : (selectableHeads[0] ?? '');

    return (
      <div className="space-y-4 animate-fade-slide-in">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsCreating(false)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#58a6ff] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            PR一覧に戻る
          </button>
          <span className="text-xs text-[#8b949e]">New pull request</span>
        </div>

        {/* ブランチ比較セレクタ */}
        <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-[#e6edf3]">変更を比較してPRを作成</h3>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-[#8b949e]">base:</span>
              <select
                value={baseBranch}
                onChange={(e) => setBaseBranch(e.target.value)}
                className="rounded-md border border-[#30363d] bg-[#0d1117] px-2.5 py-1.5 font-mono text-xs text-[#e6edf3] focus:border-[#58a6ff] focus:outline-none"
              >
                {remoteBranches.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </label>
            <span className="text-[#8b949e]">←</span>
            <label className="flex items-center gap-1.5">
              <span className="text-[#8b949e]">compare:</span>
              <select
                id="pr-compare-select"
                value={effectiveHead}
                onChange={(e) => {
                  const nextHead = e.target.value;
                  setHeadBranch(nextHead);
                  const tip = repoState.remote.branches[nextHead];
                  if (tip && !prTitle.trim()) {
                    setPrTitle(repoState.remote.commits[tip]?.message ?? '');
                  }
                }}
                className="rounded-md border border-[#30363d] bg-[#0d1117] px-2.5 py-1.5 font-mono text-xs text-[#e6edf3] focus:border-[#58a6ff] focus:outline-none"
              >
                {selectableHeads.length === 0 ? (
                  <option value="">（Push済みブランチなし）</option>
                ) : (
                  selectableHeads.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))
                )}
              </select>
            </label>
          </div>

          {selectableHeads.length === 0 && (
            <div className="rounded-md border border-[#d29922]/40 bg-[#d29922]/10 p-3 text-xs text-[#e3b341]">
              リモート（origin）にPush済みの作業ブランチが見つかりません。先にターミナルで{' '}
              <code className="rounded bg-[#0d1117] px-1 py-0.5 text-[#79c0ff]">
                git push -u origin &lt;ブランチ名&gt;
              </code>{' '}
              を実行してください。
            </div>
          )}

          {selectableHeads.length > 0 && (
            <form onSubmit={handleSubmitNewPr} className="space-y-3 pt-1">
              <div>
                <label className="mb-1 block text-xs font-medium text-[#e6edf3]" htmlFor="pr-title-input">
                  タイトル
                </label>
                <input
                  id="pr-title-input"
                  type="text"
                  value={prTitle}
                  onChange={(e) => setPrTitle(e.target.value)}
                  placeholder="例: feat: ユーザーAPIエンドポイントを更新"
                  className="w-full rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#e6edf3]" htmlFor="pr-desc-input">
                  説明（任意）
                </label>
                <textarea
                  id="pr-desc-input"
                  rows={3}
                  value={prDescription}
                  onChange={(e) => setPrDescription(e.target.value)}
                  placeholder="変更した内容やレビューしてほしいポイントを記入してください（例: Closes #1）"
                  className="w-full rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
                />
                {repoState.remote.issues.some((i) => i.status === 'open') && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-[#8b949e]">関連Issue連携:</span>
                    {repoState.remote.issues
                      .filter((i) => i.status === 'open')
                      .map((issue) => (
                        <button
                          key={issue.number}
                          id={`pr-link-issue-${issue.number}-btn`}
                          type="button"
                          title={issue.title}
                          onClick={() => {
                            const snippet = `Closes #${issue.number}`;
                            setPrDescription((prev) => {
                              if (new RegExp(`closes\\s+#${issue.number}\\b`, 'i').test(prev)) {
                                return prev;
                              }
                              const trimmed = prev.trim();
                              return trimmed ? `${trimmed}\n\n${snippet}` : snippet;
                            });
                          }}
                          className="rounded-full border border-[#3fb950]/40 bg-[#238636]/15 px-2 py-0.5 font-mono text-[11px] text-[#56d364] hover:border-[#3fb950] hover:bg-[#238636]/25 transition-colors"
                        >
                          + Closes #{issue.number}
                        </button>
                      ))}
                  </div>
                )}
              </div>

              {createError && (
                <div className="rounded-md border border-[#f85149]/50 bg-[#da3633]/15 px-3 py-2 text-xs text-[#ff7b72]">
                  {createError}
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs text-[#c9d1d9] hover:bg-[#30363d]"
                >
                  キャンセル
                </button>
                <button
                  id="create-pr-submit-btn"
                  type="submit"
                  disabled={!effectiveHead}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[#238636] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#2ea043] disabled:opacity-40 transition-colors"
                >
                  <GitPullRequest className="h-3.5 w-3.5" />
                  Create pull request
                </button>
              </div>
            </form>
          )}
        </div>

        {/* 変更差分プレビュー */}
        {effectiveHead && (
          <div className="space-y-2">
            <h4 className="text-xs font-semibold text-[#8b949e]">比較プレビュー（Files changed）</h4>
            <UnifiedDiffViewer
              diffs={previewDiffs}
              emptyMessage="選択したブランチ間に差分がありません。"
            />
          </div>
        )}
      </div>
    );
  }

  /* ------------------------------------------------------------------------
   * 2. PR 詳細画面（Conversation / Files changed サブタブ）
   * ------------------------------------------------------------------------ */
  if (selectedPr) {
    const prDiffs = getPullRequestDiff(repoState, selectedPr.number);
    const prCommits = getPullRequestCommits(repoState, selectedPr.number);
    const mergeCheck = checkPullRequestMergeable(repoState, selectedPr.number);
    const totalAdd = prDiffs.reduce((acc, d) => acc + d.additions, 0);
    const totalDel = prDiffs.reduce((acc, d) => acc + d.deletions, 0);

    const handleMergeClick = () => {
      setActionError(null);
      const res = onMergePr(selectedPr.number, mergeStrategy);
      if (!res.ok) {
        setActionError(res.error ?? 'マージできませんでした。');
      }
    };

    const handleRequestChangesSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      setActionError(null);
      const body =
        reviewText.trim() || '問題のある変更が含まれています。差分を確認して修正をお願いします。';
      const res = onRequestChanges(selectedPr.number, body);
      if (!res.ok) {
        setActionError(res.error ?? '差し戻しに失敗しました。');
        return;
      }
      setReviewText('');
      setReviewOpen(false);
      setDetailSubTab('conversation');
    };

    const handleCommentSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!commentText.trim()) return;
      onCommentPr(selectedPr.number, commentText.trim());
      setCommentText('');
    };

    return (
      <div className="space-y-3 animate-fade-slide-in">
        {/* パンくず戻りボタン */}
        <button
          type="button"
          onClick={() => {
            onSelectPr(null);
            setActionError(null);
            setReviewOpen(false);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#58a6ff] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Pull requests 一覧に戻る
        </button>

        {/* PR タイトル & ステータスヘッダー */}
        <div className="space-y-2 border-b border-[#30363d] pb-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-lg font-semibold text-[#e6edf3]">{selectedPr.title}</h2>
            <span className="font-mono text-base text-[#8b949e]">#{selectedPr.number}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {selectedPr.status === 'open' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#238636] px-2.5 py-0.5 font-semibold text-white">
                <GitPullRequest className="h-3.5 w-3.5" />
                Open
              </span>
            ) : selectedPr.status === 'merged' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#1f6feb] px-2.5 py-0.5 font-semibold text-white">
                <GitMerge className="h-3.5 w-3.5" />
                Merged
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#da3633] px-2.5 py-0.5 font-semibold text-white">
                <GitPullRequestClosed className="h-3.5 w-3.5" />
                Closed
              </span>
            )}

            {selectedPr.status === 'open' && selectedPr.reviewState === 'changes_requested' && (
              <span className="inline-flex items-center gap-1 rounded-full border border-[#f85149]/40 bg-[#da3633]/15 px-2.5 py-0.5 font-semibold text-[#ff7b72]">
                <XCircle className="h-3.5 w-3.5" />
                Changes requested
              </span>
            )}

            <span className="text-[#8b949e]">
              <strong className="text-[#e6edf3]">{selectedPr.author}</strong> が{' '}
              <code className="rounded bg-[#388bfd]/15 px-1.5 py-0.5 font-mono text-[#79c0ff]">
                {selectedPr.headBranch}
              </code>{' '}
              を{' '}
              <code className="rounded bg-[#388bfd]/15 px-1.5 py-0.5 font-mono text-[#79c0ff]">
                {selectedPr.baseBranch}
              </code>{' '}
              へマージしようとしています（{prCommits.length} コミット）
            </span>
          </div>
        </div>

        {/* Conversation / Files changed サブタブ */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#30363d]">
          <div className="flex items-center gap-1">
            <button
              id="pr-subtab-conversation"
              type="button"
              onClick={() => setDetailSubTab('conversation')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                detailSubTab === 'conversation'
                  ? 'border-[#f78166] text-[#e6edf3]'
                  : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'
              }`}
            >
              <MessageSquare className="h-3.5 w-3.5" />
              <span>Conversation</span>
              <span className="rounded-full bg-[#30363d] px-1.5 py-0.2 text-[11px] text-[#c9d1d9]">
                {selectedPr.events.length + 1}
              </span>
            </button>
            <button
              id="pr-subtab-files"
              type="button"
              onClick={() => setDetailSubTab('files')}
              className={`inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                detailSubTab === 'files'
                  ? 'border-[#f78166] text-[#e6edf3]'
                  : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'
              }`}
            >
              <FileDiffIcon className="h-3.5 w-3.5" />
              <span>Files changed</span>
              <span className="rounded-full bg-[#30363d] px-1.5 py-0.2 text-[11px] text-[#c9d1d9]">
                {prDiffs.length}
              </span>
            </button>
          </div>
          <div className="pb-1.5 font-mono text-xs flex items-center gap-2">
            <span className="text-[#3fb950]">+{totalAdd}</span>
            <span className="text-[#f85149]">-{totalDel}</span>
          </div>
        </div>

        {/* サブタブ中身 */}
        {detailSubTab === 'files' ? (
          <div className="space-y-3">
            {/* 管理者ロール時は Files changed 画面からも直接レビュー操作できる */}
            {selectedPr.status === 'open' && permissions.canReviewPullRequest && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#30363d] bg-[#161b22] px-3.5 py-2.5">
                <div className="text-xs text-[#8b949e]">
                  管理者としてコード差分を確認し、問題があれば{' '}
                  <strong className="text-[#e6edf3]">Request changes</strong>、問題なければ{' '}
                  <strong className="text-[#e6edf3]">Merge pull request</strong> を実行できます。
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setReviewOpen((o) => !o)}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[#f85149]/50 bg-[#da3633]/15 px-3 py-1.5 text-xs font-semibold text-[#ff7b72] hover:bg-[#da3633]/25 transition-colors"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    Request changes
                  </button>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      disabled={!mergeCheck.mergeable}
                      onClick={handleMergeClick}
                      className="inline-flex items-center gap-1.5 rounded-md bg-[#238636] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2ea043] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                    >
                      <GitMerge className="h-3.5 w-3.5" />
                      {mergeStrategy === 'squash' ? 'Squash and merge' : 'Merge pull request'}
                    </button>
                    <select
                      aria-label="Files changed画面のマージ方式を選択"
                      value={mergeStrategy}
                      onChange={(e) => setMergeStrategy(e.target.value as MergeStrategy)}
                      className="rounded-md border border-[#30363d] bg-[#0d1117] px-2 py-1.5 text-xs text-[#c9d1d9] focus:border-[#58a6ff] focus:outline-none"
                    >
                      <option value="merge">Merge commit</option>
                      <option value="squash">Squash and merge</option>
                    </select>
                  </div>
                  {onClosePr && (
                    <button
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        const res = onClosePr(selectedPr.number);
                        if (!res.ok) setActionError(res.error ?? 'クローズできませんでした。');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs font-semibold text-[#c9d1d9] hover:border-[#f85149]/50 hover:text-[#ff7b72] transition-colors"
                    >
                      <GitPullRequestClosed className="h-3.5 w-3.5" />
                      Close pull request
                    </button>
                  )}
                </div>
              </div>
            )}

            {actionError && (
              <div className="flex items-start gap-2 rounded-lg border border-[#f85149]/60 bg-[#da3633]/15 p-3 text-xs text-[#ffdcd7]">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#f85149] mt-0.5" />
                <span>{actionError}</span>
              </div>
            )}

            {reviewOpen && selectedPr.status === 'open' && permissions.canReviewPullRequest && (
              <RequestChangesForm
                reviewText={reviewText}
                onChange={setReviewText}
                onSubmit={handleRequestChangesSubmit}
                onCancel={() => setReviewOpen(false)}
              />
            )}

            <UnifiedDiffViewer
              diffs={prDiffs}
              emptyMessage="このPull Requestにファイル差分はありません。"
            />
          </div>
        ) : (
          <div className="space-y-3">
            {/* PR 最初の説明コメント */}
            <div className="rounded-lg border border-[#30363d] bg-[#161b22] overflow-hidden">
              <div className="flex items-center justify-between border-b border-[#30363d] bg-[#1c2128] px-3.5 py-2 text-xs">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-[#e6edf3]">{selectedPr.author}</span>
                  <span className="rounded-full border border-[#30363d] px-2 py-0.2 text-[10px] text-[#8b949e]">
                    作成者
                  </span>
                </div>
                <span className="text-[11px] text-[#8b949e]">PR を作成しました</span>
              </div>
              <div className="whitespace-pre-wrap px-3.5 py-3 text-xs leading-relaxed text-[#e6edf3]">
                <RichInlineText text={selectedPr.description} />
              </div>
            </div>

            {/* タイムラインイベント一覧 */}
            {selectedPr.events.map((evt) => {
              if (evt.type === 'commit_pushed') {
                return (
                  <div
                    key={evt.id}
                    className="flex items-center gap-2 px-2 py-1 text-xs text-[#8b949e]"
                  >
                    <GitCommitHorizontal className="h-4 w-4 shrink-0 text-[#58a6ff]" />
                    <span className="font-medium text-[#e6edf3]">{evt.author}</span>
                    <span className="truncate">{evt.body}</span>
                    {evt.commitHash && (
                      <code className="ml-auto shrink-0 rounded border border-[#30363d] bg-[#161b22] px-1.5 py-0.5 font-mono text-[11px] text-[#79c0ff]">
                        {shortHash(evt.commitHash)}
                      </code>
                    )}
                  </div>
                );
              }

              if (evt.type === 'merged') {
                return (
                  <div
                    key={evt.id}
                    className="flex items-center gap-2.5 rounded-lg border border-[#388bfd]/40 bg-[#1f6feb]/15 px-3.5 py-2.5 text-xs text-[#e6edf3]"
                  >
                    <GitMerge className="h-4 w-4 shrink-0 text-[#58a6ff]" />
                    <span>
                      <strong>{evt.author}</strong> — <RichInlineText text={evt.body} />
                    </span>
                  </div>
                );
              }

              if (evt.type === 'closed' || evt.type === 'reopened') {
                return (
                  <div
                    key={evt.id}
                    className={`flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-xs text-[#e6edf3] ${
                      evt.type === 'closed'
                        ? 'border-[#f85149]/40 bg-[#da3633]/15'
                        : 'border-[#3fb950]/40 bg-[#238636]/15'
                    }`}
                  >
                    {evt.type === 'closed' ? (
                      <GitPullRequestClosed className="h-4 w-4 shrink-0 text-[#f85149]" />
                    ) : (
                      <GitPullRequest className="h-4 w-4 shrink-0 text-[#3fb950]" />
                    )}
                    <span>
                      <strong>{evt.author}</strong> — <RichInlineText text={evt.body} />
                    </span>
                  </div>
                );
              }

              const isReject = evt.type === 'review_changes_requested';
              const isApprove = evt.type === 'review_approved';
              const borderCls = isReject
                ? 'border-[#f85149]/50'
                : isApprove
                  ? 'border-[#3fb950]/50'
                  : 'border-[#30363d]';
              const headerBg = isReject
                ? 'bg-[#da3633]/15'
                : isApprove
                  ? 'bg-[#238636]/15'
                  : 'bg-[#1c2128]';

              return (
                <div
                  key={evt.id}
                  className={`rounded-lg border ${borderCls} bg-[#161b22] overflow-hidden animate-fade-slide-in`}
                >
                  <div
                    className={`flex flex-wrap items-center justify-between gap-2 border-b border-[#30363d] ${headerBg} px-3.5 py-2 text-xs`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-[#e6edf3]">{evt.author}</span>
                      {evt.authorRole && (
                        <span className="rounded-full border border-[#30363d] bg-[#0d1117] px-2 py-0.2 text-[10px] text-[#8b949e]">
                          {evt.authorRole}
                        </span>
                      )}
                    </div>
                    {isReject && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#ff7b72]">
                        <XCircle className="h-3.5 w-3.5" />
                        変更を要求（Request changes）
                      </span>
                    )}
                    {isApprove && (
                      <span className="inline-flex items-center gap-1 font-semibold text-[#56d364]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        承認（Approved）
                      </span>
                    )}
                  </div>
                  <div className="whitespace-pre-wrap px-3.5 py-3 text-xs leading-relaxed text-[#e6edf3]">
                    <RichInlineText text={evt.body} />
                  </div>
                </div>
              );
            })}

            {/* マージ・レビュー操作ボックス（GitHub標準のマージパネル） */}
            {selectedPr.status === 'open' && (
              <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-4 space-y-3">
                {/* ステータスチェック表示 */}
                {!mergeCheck.mergeable ? (
                  <div className="flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#f85149] mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#ff7b72]">
                        このブランチにはコンフリクトがあるためマージできません
                      </p>
                      <p className="mt-0.5 text-[#8b949e]">
                        競合ファイル:{' '}
                        <code className="font-mono text-[#e6edf3]">
                          {mergeCheck.conflictedFiles.join(', ')}
                        </code>
                        。ターミナルで{' '}
                        <code className="rounded bg-[#0d1117] px-1 py-0.5 text-[#79c0ff]">
                          git pull origin {selectedPr.baseBranch}
                        </code>{' '}
                        を実行して競合を解消し、コミット＆Pushしてください。
                      </p>
                    </div>
                  </div>
                ) : selectedPr.reviewState === 'changes_requested' ? (
                  <div className="flex items-start gap-2.5 text-xs">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#d29922] mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#e3b341]">
                        レビューで変更が要求されています（Request changes）
                      </p>
                      <p className="mt-0.5 text-[#8b949e]">
                        指摘内容を修正し、新しいコミットをPushしてください。
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start gap-2.5 text-xs">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#3fb950] mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#e6edf3]">
                        ベースブランチ（{selectedPr.baseBranch}）とコンフリクトはありません
                      </p>
                      <p className="mt-0.5 text-[#8b949e]">
                        {permissions.canMergePullRequest
                          ? '問題がなければ Merge pull request でマージできます。'
                          : '管理者のレビュー完了後にマージされます。'}
                      </p>
                    </div>
                  </div>
                )}

                {actionError && (
                  <div className="flex items-start gap-2 rounded-md border border-[#f85149]/60 bg-[#da3633]/15 p-3 text-xs text-[#ffdcd7]">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-[#f85149] mt-0.5" />
                    <span>{actionError}</span>
                  </div>
                )}

                {/* アクションボタン行 */}
                <div className="flex flex-wrap items-center gap-2 border-t border-[#21262d] pt-3">
                  {permissions.canMergePullRequest ? (
                    <div className="inline-flex flex-wrap items-center gap-1.5">
                      <button
                        id="merge-pr-btn"
                        type="button"
                        disabled={!mergeCheck.mergeable}
                        onClick={handleMergeClick}
                        className="inline-flex items-center gap-1.5 rounded-md bg-[#238636] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2ea043] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <GitMerge className="h-4 w-4" />
                        {mergeStrategy === 'squash' ? 'Squash and merge' : 'Merge pull request'}
                      </button>
                      <select
                        id="merge-strategy-select"
                        aria-label="マージ方式を選択"
                        value={mergeStrategy}
                        onChange={(e) => setMergeStrategy(e.target.value as MergeStrategy)}
                        className="rounded-md border border-[#30363d] bg-[#0d1117] px-2 py-2 text-xs text-[#c9d1d9] focus:border-[#58a6ff] focus:outline-none"
                      >
                        <option value="merge">Create a merge commit</option>
                        <option value="squash">Squash and merge</option>
                      </select>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        id="merge-pr-btn-disabled"
                        type="button"
                        disabled
                        className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-4 py-2 text-xs font-semibold text-[#8b949e] opacity-60 cursor-not-allowed"
                      >
                        <Lock className="h-3.5 w-3.5" />
                        Merge pull request（権限なし）
                      </button>
                      <span className="text-[11px] text-[#8b949e]">
                        {permissions.mergeDisabledReason}
                      </span>
                    </div>
                  )}

                  {permissions.canReviewPullRequest && (
                    <button
                      id="open-request-changes-btn"
                      type="button"
                      onClick={() => setReviewOpen((o) => !o)}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#f85149]/50 bg-[#da3633]/15 px-3.5 py-2 text-xs font-semibold text-[#ff7b72] hover:bg-[#da3633]/25 transition-colors"
                    >
                      <XCircle className="h-4 w-4" />
                      Request changes
                    </button>
                  )}

                  {permissions.canReviewPullRequest && onClosePr && (
                    <button
                      id="close-pr-btn"
                      type="button"
                      onClick={() => {
                        setActionError(null);
                        const res = onClosePr(selectedPr.number);
                        if (!res.ok) setActionError(res.error ?? 'クローズできませんでした。');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3.5 py-2 text-xs font-semibold text-[#c9d1d9] hover:border-[#f85149]/50 hover:text-[#ff7b72] transition-colors"
                    >
                      <GitPullRequestClosed className="h-4 w-4" />
                      Close pull request
                    </button>
                  )}
                </div>

                {/* Request changes 入力フォーム */}
                {reviewOpen && permissions.canReviewPullRequest && (
                  <RequestChangesForm
                    reviewText={reviewText}
                    onChange={setReviewText}
                    onSubmit={handleRequestChangesSubmit}
                    onCancel={() => setReviewOpen(false)}
                  />
                )}
              </div>
            )}

            {/* クローズ済みPRの再オープンパネル */}
            {selectedPr.status === 'closed' && permissions.canReviewPullRequest && onReopenPr && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#30363d] bg-[#161b22] px-4 py-3 text-xs">
                <span className="text-[#8b949e]">
                  この Pull Request はクローズされています。
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const res = onReopenPr(selectedPr.number);
                    if (!res.ok) setActionError(res.error ?? '再オープンできませんでした。');
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 font-semibold text-[#e6edf3] hover:bg-[#30363d]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Reopen pull request
                </button>
              </div>
            )}

            {/* 通常コメント投稿欄 */}
            <form
              onSubmit={handleCommentSubmit}
              className="rounded-lg border border-[#30363d] bg-[#161b22] p-3 space-y-2"
            >
              <textarea
                rows={2}
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="コメントを追加..."
                className="w-full rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
              />
              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={!commentText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs font-semibold text-[#e6edf3] hover:bg-[#30363d] disabled:opacity-40 transition-colors"
                >
                  <Send className="h-3.5 w-3.5" />
                  コメントを投稿
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  /* ------------------------------------------------------------------------
   * 3. PR 一覧画面
   * ------------------------------------------------------------------------ */
  const filteredPrs = prs.filter((p) => p.status === filterStatus);

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1 rounded-lg border border-[#30363d] bg-[#161b22] p-1 text-xs">
          <button
            type="button"
            onClick={() => setFilterStatus('open')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              filterStatus === 'open'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <GitPullRequest className="h-3.5 w-3.5 text-[#3fb950]" />
            <span>Open ({openCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('merged')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              filterStatus === 'merged'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <GitMerge className="h-3.5 w-3.5 text-[#58a6ff]" />
            <span>Merged ({mergedCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setFilterStatus('closed')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              filterStatus === 'closed'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <GitPullRequestClosed className="h-3.5 w-3.5 text-[#f85149]" />
            <span>Closed ({closedCount})</span>
          </button>
        </div>

        <button
          id="new-pr-btn"
          type="button"
          onClick={openNewPrScreen}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#238636] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2ea043] transition-colors"
        >
          <Plus className="h-3.5 w-3.5" />
          New pull request
        </button>
      </div>

      {/* PR リスト本体 */}
      <div
        id="pr-list-panel"
        className="overflow-hidden rounded-lg border border-[#30363d] bg-[#161b22]"
      >
        {filteredPrs.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2">
            <GitPullRequest className="mx-auto h-7 w-7 text-[#6e7681]" />
            <p className="text-sm font-medium text-[#e6edf3]">
              {filterStatus === 'open'
                ? 'オープンな Pull Request はありません'
                : filterStatus === 'merged'
                  ? 'マージ済みの Pull Request はありません'
                  : 'クローズ済みの Pull Request はありません'}
            </p>
            <p className="text-xs text-[#8b949e]">
              {filterStatus === 'open'
                ? 'ブランチを Push した後、「New pull request」から PR を作成できます。'
                : filterStatus === 'merged'
                  ? 'PR がマージされるとここに履歴が表示されます。'
                  : '却下・クローズされた PR がここに表示されます。'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#21262d]">
            {filteredPrs.map((pr) => {
              const mergeCheck =
                pr.status === 'open'
                  ? checkPullRequestMergeable(repoState, pr.number)
                  : { mergeable: true, conflictedFiles: [] };
              return (
                <li key={pr.number}>
                  <button
                    type="button"
                    onClick={() => {
                      setDetailSubTab('conversation');
                      setActionError(null);
                      setReviewOpen(false);
                      onSelectPr(pr.number);
                    }}
                    className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-[#1c2128] transition-colors"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      {pr.status === 'open' ? (
                        <GitPullRequest className="mt-0.5 h-4 w-4 shrink-0 text-[#3fb950]" />
                      ) : pr.status === 'merged' ? (
                        <GitMerge className="mt-0.5 h-4 w-4 shrink-0 text-[#58a6ff]" />
                      ) : (
                        <GitPullRequestClosed className="mt-0.5 h-4 w-4 shrink-0 text-[#f85149]" />
                      )}
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#e6edf3]">{pr.title}</span>
                          {pr.status === 'open' && pr.reviewState === 'changes_requested' && (
                            <span className="rounded-full border border-[#f85149]/40 bg-[#da3633]/15 px-2 py-0.2 text-[10px] font-semibold text-[#ff7b72]">
                              変更要求あり
                            </span>
                          )}
                          {pr.status === 'open' && !mergeCheck.mergeable && (
                            <span className="rounded-full border border-[#f85149]/40 bg-[#da3633]/15 px-2 py-0.2 text-[10px] font-semibold text-[#ff7b72]">
                              コンフリクトあり
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8b949e]">
                          <span className="font-mono">#{pr.number}</span>
                          <span>·</span>
                          <span>作成者: {pr.author}</span>
                          <span>·</span>
                          <code className="rounded bg-[#0d1117] px-1.5 py-0.2 font-mono text-[#79c0ff]">
                            {pr.baseBranch} ← {pr.headBranch}
                          </code>
                        </div>
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1 text-xs text-[#8b949e]">
                      <MessageSquare className="h-3.5 w-3.5" />
                      <span>{pr.events.length}</span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

/** 管理者用の Request changes 入力フォーム */
function RequestChangesForm({
  reviewText,
  onChange,
  onSubmit,
  onCancel,
}: {
  reviewText: string;
  onChange: (value: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onCancel: () => void;
}) {
  const templates: Array<{ label: string; body: string }> = [
    {
      label: '秘密鍵の直書き指摘',
      body: '秘密鍵（シークレットキー）が直書きされています。環境変数へ切り替えて再Pushしてください。',
    },
    {
      label: 'SQLインジェクション指摘',
      body: 'SQL文字列連結による SQLインジェクション脆弱性があります。プレースホルダ（?）によるパラメータバインドへ修正してください。',
    },
    {
      label: 'XSS（innerHTML）指摘',
      body: 'innerHTML にユーザー入力を直接代入しており XSS 脆弱性があります。textContent へ修正してください。',
    },
    {
      label: '割引計算バグ指摘',
      body: '計算ロジックにバグが見つかりました（割引が加算されています）。差分を確認して修正をお願いします。',
    },
    {
      label: '重要ファイル誤削除指摘',
      body: '重要なファイルが誤って削除されています。この変更はマージできません。',
    },
  ];

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-lg border border-[#f85149]/40 bg-[#0d1117] p-3 space-y-2.5 animate-fade-slide-in"
    >
      <div className="text-xs font-semibold text-[#ff7b72]">
        差し戻し理由を入力（Request changes）
      </div>
      <div className="flex flex-wrap gap-1.5">
        {templates.map((tpl) => (
          <button
            key={tpl.label}
            type="button"
            onClick={() => onChange(tpl.body)}
            className="rounded-full border border-[#30363d] bg-[#161b22] px-2.5 py-1 text-[11px] text-[#8b949e] hover:border-[#58a6ff] hover:text-[#e6edf3] transition-colors"
          >
            定型文: {tpl.label}
          </button>
        ))}
      </div>
      <textarea
        id="request-changes-textarea"
        rows={3}
        value={reviewText}
        onChange={(e) => onChange(e.target.value)}
        placeholder="修正してほしい箇所や理由を具体的に伝えてください..."
        className="w-full rounded-md border border-[#30363d] bg-[#161b22] px-3 py-2 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#f85149] focus:outline-none"
      />
      <div className="flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs text-[#c9d1d9] hover:bg-[#30363d]"
        >
          キャンセル
        </button>
        <button
          id="submit-request-changes-btn"
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-md bg-[#da3633] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#f85149] transition-colors"
        >
          <XCircle className="h-3.5 w-3.5" />
          Request changes を送信
        </button>
      </div>
    </form>
  );
}
