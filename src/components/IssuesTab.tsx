import { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  CircleDot,
  GitMerge,
  MessageSquare,
  Plus,
  RotateCcw,
  Send,
  Tag,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import {
  ISSUE_LABEL_META,
  type GitRepoState,
  type Issue,
  type IssueLabel,
} from '../git/index.ts';
import { RichInlineText } from './RichInlineText.tsx';

const ALL_LABELS: IssueLabel[] = [
  'bug',
  'incident',
  'security',
  'enhancement',
  'duplicate',
  'needs-repro',
  'documentation',
];

const COMMENT_TEMPLATES: Array<{ label: string; body: string }> = [
  {
    label: '再現手順の依頼',
    body: 'ご報告ありがとうございます。原因調査のため、以下の情報を教えていただけますか？\n1. 期待する動作と実際の動作\n2. 再現手順（1, 2, 3...）\n3. ご利用環境（OS / ブラウザ / バージョン）',
  },
  {
    label: '重複Issue案内',
    body: '同様の不具合が既存 Issue で報告・対応中のため、Duplicate としてこちらをクローズします。以降の進捗は元 Issue をご確認ください。',
  },
  {
    label: '原因調査中',
    body: '状況を確認しました。現在こちらで原因調査を進めており、修正PRを作成し次第ご連絡します。',
  },
];

interface IssuesTabProps {
  repoState: GitRepoState;
  selectedIssueNumber: number | null;
  onSelectIssue: (issueNumber: number | null) => void;
  onCreateIssue: (params: {
    title: string;
    body: string;
    labels: IssueLabel[];
  }) => { ok: boolean; error?: string; issueNumber?: number };
  onCommentIssue: (issueNumber: number, body: string) => { ok: boolean; error?: string };
  onToggleLabel: (issueNumber: number, label: IssueLabel) => { ok: boolean; error?: string };
  onToggleAssignee: (issueNumber: number, assignee?: string) => { ok: boolean; error?: string };
  onCloseIssue: (issueNumber: number) => { ok: boolean; error?: string };
  onReopenIssue: (issueNumber: number) => { ok: boolean; error?: string };
  onJumpToPr?: (prNumber: number) => void;
}

/** GitHub Issues タブ（一覧・起票・ラベル付与・担当アサイン・コメント・Close/Reopen・PR自動クローズ表示） */
export function IssuesTab({
  repoState,
  selectedIssueNumber,
  onSelectIssue,
  onCreateIssue,
  onCommentIssue,
  onToggleLabel,
  onToggleAssignee,
  onCloseIssue,
  onReopenIssue,
  onJumpToPr,
}: IssuesTabProps) {
  const [statusFilter, setStatusFilter] = useState<'open' | 'closed'>('open');
  const [isCreating, setIsCreating] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [selectedLabels, setSelectedLabels] = useState<IssueLabel[]>(['incident']);
  const [createError, setCreateError] = useState<string | null>(null);
  const [commentText, setCommentText] = useState('');
  const [actionError, setActionError] = useState<string | null>(null);

  const issues = repoState.remote.issues ?? [];
  const openCount = issues.filter((i) => i.status === 'open').length;
  const closedCount = issues.filter((i) => i.status === 'closed').length;

  const selectedIssue: Issue | undefined =
    selectedIssueNumber !== null
      ? issues.find((i) => i.number === selectedIssueNumber)
      : undefined;

  const toggleNewLabel = (label: IssueLabel) => {
    setSelectedLabels((prev) =>
      prev.includes(label) ? prev.filter((l) => l !== label) : [...prev, label],
    );
  };

  const handleSubmitIssue = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    const res = onCreateIssue({ title, body, labels: selectedLabels });
    if (!res.ok) {
      setCreateError(res.error ?? 'Issue の作成に失敗しました。');
      return;
    }
    setIsCreating(false);
    setTitle('');
    setBody('');
    setSelectedLabels(['incident']);
    if (res.issueNumber !== undefined) {
      onSelectIssue(res.issueNumber);
    }
  };

  /* ------------------------------------------------------------------------
   * 1. New Issue 作成フォーム
   * ------------------------------------------------------------------------ */
  if (isCreating) {
    return (
      <div className="space-y-4 animate-fade-slide-in">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setIsCreating(false)}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#58a6ff] hover:underline"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Issues 一覧に戻る
          </button>
          <span className="text-xs text-[#8b949e]">New issue</span>
        </div>

        <form
          onSubmit={handleSubmitIssue}
          className="rounded-lg border border-[#30363d] bg-[#161b22] p-4 space-y-3"
        >
          <h3 className="text-sm font-semibold text-[#e6edf3]">新しい Issue を起票する</h3>
          <div>
            <label
              htmlFor="issue-title-input"
              className="mb-1 block text-xs font-medium text-[#e6edf3]"
            >
              タイトル
            </label>
            <input
              id="issue-title-input"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例: 本番APIのHTTPS未対応障害 / 300%課金バグの緊急対応"
              className="w-full rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
            />
          </div>

          <div>
            <label
              htmlFor="issue-body-input"
              className="mb-1 block text-xs font-medium text-[#e6edf3]"
            >
              詳細説明（期待動作・実際の動作・再現手順・環境など）
            </label>
            <textarea
              id="issue-body-input"
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="発見した事象や影響範囲、再現手順を記入してください..."
              className="w-full rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <span className="inline-flex items-center gap-1 text-xs font-medium text-[#e6edf3]">
              <Tag className="h-3.5 w-3.5 text-[#8b949e]" />
              ラベルを選択
            </span>
            <div className="flex flex-wrap gap-1.5">
              {ALL_LABELS.map((label) => {
                const active = selectedLabels.includes(label);
                const meta = ISSUE_LABEL_META[label];
                return (
                  <button
                    key={label}
                    id={`new-issue-label-${label}`}
                    type="button"
                    onClick={() => toggleNewLabel(label)}
                    title={meta.description}
                    className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-all active:scale-95 ${
                      active
                        ? meta.badgeClass
                        : 'border-[#30363d] bg-[#0d1117] text-[#8b949e] hover:text-[#e6edf3]'
                    }`}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {createError && (
            <div className="rounded-md border border-[#f85149]/50 bg-[#da3633]/15 px-3 py-2 text-xs text-[#ff7b72]">
              {createError}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setIsCreating(false)}
              className="rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs text-[#c9d1d9] hover:bg-[#30363d]"
            >
              キャンセル
            </button>
            <button
              id="create-issue-submit-btn"
              type="submit"
              className="inline-flex items-center gap-1.5 rounded-md bg-[#238636] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#2ea043] active:scale-[0.98] transition-all"
            >
              <CircleDot className="h-3.5 w-3.5" />
              Submit new issue
            </button>
          </div>
        </form>
      </div>
    );
  }

  /* ------------------------------------------------------------------------
   * 2. Issue 詳細画面
   * ------------------------------------------------------------------------ */
  if (selectedIssue) {
    const isAssignedToMe = selectedIssue.assignees.includes('you');

    const handleCommentSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      if (!commentText.trim()) return;
      setActionError(null);
      const res = onCommentIssue(selectedIssue.number, commentText.trim());
      if (!res.ok) {
        setActionError(res.error ?? 'コメント投稿に失敗しました。');
        return;
      }
      setCommentText('');
    };

    return (
      <div className="space-y-3 animate-fade-slide-in">
        <button
          type="button"
          onClick={() => {
            onSelectIssue(null);
            setActionError(null);
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#58a6ff] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Issues 一覧に戻る
        </button>

        {/* ヘッダー */}
        <div className="space-y-2 border-b border-[#30363d] pb-3">
          <div className="flex flex-wrap items-baseline gap-2">
            <h2 className="text-lg font-semibold text-[#e6edf3]">{selectedIssue.title}</h2>
            <span className="font-mono text-base text-[#8b949e]">#{selectedIssue.number}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            {selectedIssue.status === 'open' ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#238636] px-2.5 py-0.5 font-semibold text-white">
                <CircleDot className="h-3.5 w-3.5" />
                Open
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-[#30363d] px-2.5 py-0.5 font-semibold text-[#e6edf3]">
                <CheckCircle2 className="h-3.5 w-3.5 text-[#3fb950]" />
                Closed
              </span>
            )}
            {selectedIssue.closedByPrNumber && (
              <button
                type="button"
                onClick={() => onJumpToPr?.(selectedIssue.closedByPrNumber!)}
                className="inline-flex items-center gap-1 rounded-full border border-[#388bfd]/50 bg-[#1f6feb]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#79c0ff] hover:bg-[#1f6feb]/25"
              >
                <GitMerge className="h-3 w-3" />
                PR #{selectedIssue.closedByPrNumber} で自動クローズ
              </button>
            )}
            <span className="text-[#8b949e]">
              <strong className="text-[#e6edf3]">{selectedIssue.author}</strong> が起票 · コメント{' '}
              {selectedIssue.events.filter((e) => e.type === 'comment').length}件
            </span>
          </div>
        </div>

        {/* 操作バー（アサイン・ラベル切替） */}
        <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-3 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="text-[#8b949e]">担当:</span>
              {selectedIssue.assignees.length > 0 ? (
                selectedIssue.assignees.map((a) => (
                  <span
                    key={a}
                    className="inline-flex items-center gap-1 rounded-full border border-[#3fb950]/40 bg-[#238636]/15 px-2 py-0.5 font-mono text-[11px] font-semibold text-[#56d364]"
                  >
                    <UserCheck className="h-3 w-3" />
                    {a}
                  </span>
                ))
              ) : (
                <span className="text-[11px] text-[#6e7681]">未割り当て</span>
              )}
            </div>

            <button
              id="issue-assign-self-btn"
              type="button"
              onClick={() => onToggleAssignee(selectedIssue.number, 'you')}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-all active:scale-95 ${
                isAssignedToMe
                  ? 'border-[#3fb950]/50 bg-[#238636]/20 text-[#56d364]'
                  : 'border-[#30363d] bg-[#21262d] text-[#e6edf3] hover:border-[#58a6ff]'
              }`}
            >
              {isAssignedToMe ? (
                <>
                  <UserCheck className="h-3.5 w-3.5" />
                  担当中（解除する）
                </>
              ) : (
                <>
                  <UserPlus className="h-3.5 w-3.5" />
                  自分を担当にする
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 border-t border-[#21262d] pt-2.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-[#8b949e] mr-1">
              <Tag className="h-3 w-3" />
              ラベル:
            </span>
            {ALL_LABELS.map((label) => {
              const active = selectedIssue.labels.includes(label);
              const meta = ISSUE_LABEL_META[label];
              return (
                <button
                  key={label}
                  id={`issue-label-toggle-${label}`}
                  type="button"
                  onClick={() => onToggleLabel(selectedIssue.number, label)}
                  title={meta.description}
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition-all active:scale-95 ${
                    active
                      ? meta.badgeClass
                      : 'border-[#30363d] bg-[#0d1117] text-[#6e7681] hover:text-[#c9d1d9]'
                  }`}
                >
                  {meta.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* 本文 */}
        <div className="rounded-lg border border-[#30363d] bg-[#161b22] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#30363d] bg-[#1c2128] px-3.5 py-2 text-xs">
            <span className="font-semibold text-[#e6edf3]">{selectedIssue.author}</span>
            <span className="text-[11px] text-[#8b949e]">Issue を起票しました</span>
          </div>
          <div className="whitespace-pre-wrap px-3.5 py-3 text-xs leading-relaxed text-[#e6edf3]">
            <RichInlineText text={selectedIssue.body} />
          </div>
        </div>

        {/* タイムライン */}
        {selectedIssue.events.map((evt) => {
          if (evt.type === 'comment') {
            return (
              <div
                key={evt.id}
                className="rounded-lg border border-[#30363d] bg-[#161b22] overflow-hidden animate-fade-slide-in"
              >
                <div className="flex items-center justify-between border-b border-[#30363d] bg-[#1c2128] px-3.5 py-1.5 text-xs">
                  <span className="font-semibold text-[#e6edf3]">{evt.author}</span>
                  {evt.authorRole && (
                    <span className="rounded-full border border-[#30363d] px-2 py-0.2 text-[10px] text-[#8b949e]">
                      {evt.authorRole}
                    </span>
                  )}
                </div>
                <div className="whitespace-pre-wrap px-3.5 py-2.5 text-xs leading-relaxed text-[#e6edf3]">
                  <RichInlineText text={evt.body} />
                </div>
              </div>
            );
          }
          return (
            <div
              key={evt.id}
              className="flex flex-wrap items-center gap-2 px-2 py-0.5 text-[11px] text-[#8b949e]"
            >
              {evt.type === 'closed_by_pr' ? (
                <GitMerge className="h-3.5 w-3.5 text-[#58a6ff]" />
              ) : evt.type === 'closed' ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-[#3fb950]" />
              ) : (
                <CircleDot className="h-3.5 w-3.5 text-[#8b949e]" />
              )}
              <strong className="text-[#c9d1d9]">{evt.author}</strong>
              <span>{evt.body}</span>
            </div>
          );
        })}

        {actionError && (
          <div className="rounded-md border border-[#f85149]/50 bg-[#da3633]/15 px-3 py-2 text-xs text-[#ff7b72]">
            {actionError}
          </div>
        )}

        {/* コメント＆クローズ / 再オープン欄 */}
        <form
          onSubmit={handleCommentSubmit}
          className="rounded-lg border border-[#30363d] bg-[#161b22] p-3 space-y-2.5"
        >
          <div className="flex flex-wrap gap-1.5">
            {COMMENT_TEMPLATES.map((tpl) => (
              <button
                key={tpl.label}
                type="button"
                onClick={() => setCommentText(tpl.body)}
                className="rounded-full border border-[#30363d] bg-[#0d1117] px-2.5 py-0.5 text-[11px] text-[#8b949e] hover:border-[#58a6ff] hover:text-[#e6edf3] transition-colors"
              >
                定型文: {tpl.label}
              </button>
            ))}
          </div>

          <textarea
            id="issue-comment-input"
            rows={2}
            value={commentText}
            onChange={(e) => setCommentText(e.target.value)}
            placeholder="再現手順の確認や対応状況をコメント..."
            className="w-full rounded-md border border-[#30363d] bg-[#0d1117] px-3 py-2 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            {selectedIssue.status === 'open' ? (
              <button
                id="close-issue-btn"
                type="button"
                onClick={() => onCloseIssue(selectedIssue.number)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs font-semibold text-[#c9d1d9] hover:border-[#f85149]/50 hover:text-[#ff7b72] active:scale-[0.98] transition-all"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Close issue
              </button>
            ) : (
              <button
                id="reopen-issue-btn"
                type="button"
                onClick={() => onReopenIssue(selectedIssue.number)}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs font-semibold text-[#e6edf3] hover:bg-[#30363d] active:scale-[0.98] transition-all"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Reopen issue
              </button>
            )}

            <button
              id="issue-comment-submit-btn"
              type="submit"
              disabled={!commentText.trim()}
              className="inline-flex items-center gap-1.5 rounded-md bg-[#238636] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#2ea043] disabled:opacity-40 active:scale-[0.98] transition-all"
            >
              <Send className="h-3.5 w-3.5" />
              Comment
            </button>
          </div>
        </form>
      </div>
    );
  }

  /* ------------------------------------------------------------------------
   * 3. Issue 一覧画面
   * ------------------------------------------------------------------------ */
  const filtered = issues.filter((i) => i.status === statusFilter);

  return (
    <div id="issues-list-panel" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1 rounded-lg border border-[#30363d] bg-[#161b22] p-1 text-xs">
          <button
            type="button"
            onClick={() => setStatusFilter('open')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              statusFilter === 'open'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <CircleDot className="h-3.5 w-3.5 text-[#3fb950]" />
            <span>Open ({openCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setStatusFilter('closed')}
            className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 font-medium transition-colors ${
              statusFilter === 'closed'
                ? 'bg-[#21262d] text-[#e6edf3]'
                : 'text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-[#8b949e]" />
            <span>Closed ({closedCount})</span>
          </button>
        </div>

        <button
          id="new-issue-btn"
          type="button"
          onClick={() => {
            setCreateError(null);
            setIsCreating(true);
          }}
          className="inline-flex items-center gap-1.5 rounded-md bg-[#238636] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2ea043] active:scale-[0.98] transition-all"
        >
          <Plus className="h-3.5 w-3.5" />
          New issue
        </button>
      </div>

      <div className="overflow-hidden rounded-lg border border-[#30363d] bg-[#161b22]">
        {filtered.length === 0 ? (
          <div className="px-4 py-10 text-center space-y-2">
            <CircleDot className="mx-auto h-7 w-7 text-[#6e7681]" />
            <p className="text-sm font-medium text-[#e6edf3]">
              {statusFilter === 'open'
                ? 'オープンな Issue はありません'
                : 'クローズ済みの Issue はありません'}
            </p>
            <p className="text-xs text-[#8b949e]">
              {statusFilter === 'open'
                ? '障害やバグを発見したら「New issue」から起票して記録を残しましょう。'
                : 'PR の Closes #N 連携やトリアージでクローズされた Issue が表示されます。'}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[#21262d]">
            {filtered.map((issue) => (
              <li key={issue.number}>
                <button
                  id={`issue-item-${issue.number}`}
                  type="button"
                  onClick={() => {
                    setActionError(null);
                    onSelectIssue(issue.number);
                  }}
                  className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left hover:bg-[#1c2128] transition-colors"
                >
                  <div className="flex min-w-0 items-start gap-2.5">
                    {issue.status === 'open' ? (
                      <CircleDot className="mt-0.5 h-4 w-4 shrink-0 text-[#3fb950]" />
                    ) : (
                      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#8b949e]" />
                    )}
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-[#e6edf3]">{issue.title}</span>
                        {issue.labels.map((label) => (
                          <span
                            key={label}
                            className={`rounded-full border px-2 py-0.2 text-[10px] font-semibold ${ISSUE_LABEL_META[label].badgeClass}`}
                          >
                            {label}
                          </span>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[#8b949e]">
                        <span className="font-mono">#{issue.number}</span>
                        <span>·</span>
                        <span>起票: {issue.author}</span>
                        {issue.assignees.length > 0 && (
                          <>
                            <span>·</span>
                            <span className="text-[#56d364]">
                              担当: {issue.assignees.join(', ')}
                            </span>
                          </>
                        )}
                        {issue.closedByPrNumber && (
                          <>
                            <span>·</span>
                            <span className="font-mono text-[#79c0ff]">
                              PR #{issue.closedByPrNumber} でクローズ
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-1 text-xs text-[#8b949e]">
                    <MessageSquare className="h-3.5 w-3.5" />
                    <span>{issue.events.filter((e) => e.type === 'comment').length}</span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
