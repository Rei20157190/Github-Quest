import { useRef, useState, type ReactNode } from 'react';
import {
  BookMarked,
  CircleDot,
  Code2,
  GitCommitHorizontal,
  GitPullRequest,
  Monitor,
  Terminal as TerminalIcon,
} from 'lucide-react';
import type { GitRepoState, IssueLabel } from '../git/index.ts';
import type { PlayerRole } from '../game/roles.ts';
import { CodeTab } from './CodeTab.tsx';
import { CommitsTab } from './CommitsTab.tsx';
import { IssuesTab } from './IssuesTab.tsx';
import { PullRequestsTab, type MergeStrategy } from './PullRequestsTab.tsx';
import { RoleBadge } from './RoleBadge.tsx';
import {
  TerminalPanel,
  type QuickCommandChip,
  type TerminalEntry,
} from './TerminalPanel.tsx';

export type RepoMainTab = 'code' | 'issues' | 'pulls' | 'commits';

interface RepositoryWorkspaceProps {
  repoState: GitRepoState;
  role: PlayerRole;
  activeTab: RepoMainTab;
  onChangeTab: (tab: RepoMainTab) => void;
  mobilePane?: 'github' | 'terminal';
  onChangeMobilePane?: (pane: 'github' | 'terminal') => void;
  selectedPrNumber: number | null;
  onSelectPr: (prNumber: number | null) => void;
  selectedIssueNumber: number | null;
  onSelectIssue: (issueNumber: number | null) => void;
  terminalEntries: TerminalEntry[];
  quickChips: QuickCommandChip[];
  onExecuteCommand: (command: string) => void;
  onClearTerminal: () => void;
  onSaveFile: (filePath: string, content: string) => void;
  onDeleteFile: (filePath: string) => void;
  onSwitchBranch: (branchName: string) => void;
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
  onCreateIssue: (params: {
    title: string;
    body: string;
    labels: IssueLabel[];
  }) => { ok: boolean; error?: string; issueNumber?: number };
  onCommentIssue: (issueNumber: number, body: string) => { ok: boolean; error?: string };
  onToggleIssueLabel: (issueNumber: number, label: IssueLabel) => { ok: boolean; error?: string };
  onToggleIssueAssignee: (issueNumber: number, assignee?: string) => { ok: boolean; error?: string };
  onCloseIssue: (issueNumber: number) => { ok: boolean; error?: string };
  onReopenIssue: (issueNumber: number) => { ok: boolean; error?: string };
  /** 上部に差し込むミッション進捗・ヒント用スロットまたはサンドボックス操作バー */
  missionBanner?: ReactNode;
}

/**
 * GitHub風リポジトリ画面（Code / Issues / Pull requests / Commits）と右側の疑似ターミナルを統合するワークスペース。
 * PCでは2カラム表示、モバイルでは「GitHub画面 / ターミナル」のタブ切り替えに自動対応する。
 */
export function RepositoryWorkspace({
  repoState,
  role,
  activeTab,
  onChangeTab,
  mobilePane: controlledMobilePane,
  onChangeMobilePane,
  selectedPrNumber,
  onSelectPr,
  selectedIssueNumber,
  onSelectIssue,
  terminalEntries,
  quickChips,
  onExecuteCommand,
  onClearTerminal,
  onSaveFile,
  onDeleteFile,
  onSwitchBranch,
  onCreatePr,
  onMergePr,
  onClosePr,
  onReopenPr,
  onRequestChanges,
  onCommentPr,
  onCreateIssue,
  onCommentIssue,
  onToggleIssueLabel,
  onToggleIssueAssignee,
  onCloseIssue,
  onReopenIssue,
  missionBanner,
}: RepositoryWorkspaceProps) {
  const [internalMobilePane, setInternalMobilePane] = useState<'github' | 'terminal'>('github');
  const mobilePane = controlledMobilePane ?? internalMobilePane;
  const setMobilePane = (pane: 'github' | 'terminal') => {
    if (onChangeMobilePane) {
      onChangeMobilePane(pane);
    } else {
      setInternalMobilePane(pane);
    }
  };

  const [terminalInput, setTerminalInput] = useState('');
  const terminalInputRef = useRef<HTMLInputElement>(null);

  const openIssueCount = (repoState.remote.issues ?? []).filter((i) => i.status === 'open').length;
  const openPrCount = repoState.remote.pullRequests.filter((p) => p.status === 'open').length;
  const totalCommitCount = Object.keys({
    ...repoState.remote.commits,
    ...repoState.commits,
  }).length;

  /** CommitsTabなどからSHAやコマンドをターミナル入力欄へ差し込む */
  const handleInsertTerminalText = (text: string, mode: 'append' | 'replace' = 'append') => {
    setTerminalInput((prev) => {
      if (mode === 'replace' || !prev.trim()) {
        return text;
      }
      const sep = prev.endsWith(' ') ? '' : ' ';
      return `${prev}${sep}${text}`;
    });
    setMobilePane('terminal');
    requestAnimationFrame(() => {
      const el = terminalInputRef.current;
      if (!el) return;
      el.focus();
      const len = el.value.length;
      el.setSelectionRange(len, len);
    });
  };

  return (
    <div className="space-y-3">
      {/* GitHub風リポジトリヘッダー + タブナビゲーション */}
      <div className="rounded-lg border border-[#30363d] bg-[#161b22]">
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 pb-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <BookMarked className="h-4 w-4 shrink-0 text-[#8b949e]" />
            <span className="text-sm text-[#58a6ff] font-medium">{repoState.owner}</span>
            <span className="text-[#8b949e]">/</span>
            <span className="text-sm font-bold text-[#e6edf3]">{repoState.repoName}</span>
            <span className="rounded-full border border-[#30363d] px-2 py-0.2 text-[11px] font-medium text-[#8b949e]">
              Public
            </span>
          </div>
          <RoleBadge role={role} />
        </div>

        {/* Code / Issues / Pull requests / Commits タブバー */}
        <nav
          aria-label="リポジトリタブ"
          className="flex items-center gap-0.5 sm:gap-1 overflow-x-auto border-t border-[#21262d] px-2 sm:px-3 pt-1"
        >
          <button
            id="repo-tab-code"
            type="button"
            onClick={() => {
              onChangeTab('code');
              setMobilePane('github');
            }}
            className={`inline-flex shrink-0 items-center gap-1 sm:gap-1.5 border-b-2 px-2 sm:px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'code'
                ? 'border-[#f78166] text-[#e6edf3]'
                : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <Code2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            <span>Code</span>
          </button>

          <button
            id="repo-tab-issues"
            type="button"
            onClick={() => {
              onChangeTab('issues');
              setMobilePane('github');
            }}
            className={`inline-flex shrink-0 items-center gap-1 sm:gap-1.5 border-b-2 px-2 sm:px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'issues'
                ? 'border-[#f78166] text-[#e6edf3]'
                : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <CircleDot className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            <span>Issues</span>
            {openIssueCount > 0 && (
              <span className="rounded-full bg-[#30363d] px-1.5 py-0.2 text-[11px] font-semibold text-[#e6edf3]">
                {openIssueCount}
              </span>
            )}
          </button>

          <button
            id="repo-tab-pulls"
            type="button"
            onClick={() => {
              onChangeTab('pulls');
              setMobilePane('github');
            }}
            className={`inline-flex shrink-0 items-center gap-1 sm:gap-1.5 border-b-2 px-2 sm:px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'pulls'
                ? 'border-[#f78166] text-[#e6edf3]'
                : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <GitPullRequest className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            <span className="sm:hidden">PR</span>
            <span className="hidden sm:inline">Pull requests</span>
            {openPrCount > 0 && (
              <span className="rounded-full bg-[#30363d] px-1.5 py-0.2 text-[11px] font-semibold text-[#e6edf3]">
                {openPrCount}
              </span>
            )}
          </button>

          <button
            id="repo-tab-commits"
            type="button"
            onClick={() => {
              onChangeTab('commits');
              setMobilePane('github');
            }}
            className={`inline-flex shrink-0 items-center gap-1 sm:gap-1.5 border-b-2 px-2 sm:px-3 py-2 text-xs font-semibold transition-colors ${
              activeTab === 'commits'
                ? 'border-[#f78166] text-[#e6edf3]'
                : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'
            }`}
          >
            <GitCommitHorizontal className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
            <span>Commits</span>
            <span className="rounded-full bg-[#30363d] px-1.5 py-0.2 text-[11px] text-[#c9d1d9]">
              {totalCommitCount}
            </span>
          </button>
        </nav>
      </div>

      {/* ミッションガイドバナー（ステージ実行時 / サンドボックス実行時に表示） */}
      {missionBanner}

      {/* モバイル用ペイン切替（xl未満で表示） */}
      <div className="grid grid-cols-2 gap-1.5 rounded-lg border border-[#30363d] bg-[#161b22] p-1 xl:hidden">
        <button
          id="mobile-pane-github"
          type="button"
          onClick={() => setMobilePane('github')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
            mobilePane === 'github'
              ? 'bg-[#21262d] text-[#e6edf3]'
              : 'text-[#8b949e] hover:text-[#e6edf3]'
          }`}
        >
          <Monitor className="h-3.5 w-3.5" />
          GitHub 画面
        </button>
        <button
          id="mobile-pane-terminal"
          type="button"
          onClick={() => setMobilePane('terminal')}
          className={`inline-flex items-center justify-center gap-1.5 rounded-md py-1.5 text-xs font-semibold transition-colors ${
            mobilePane === 'terminal'
              ? 'bg-[#21262d] text-[#e6edf3]'
              : 'text-[#8b949e] hover:text-[#e6edf3]'
          }`}
        >
          <TerminalIcon className="h-3.5 w-3.5 text-[#3fb950]" />
          ターミナル
        </button>
      </div>

      {/* PC 2カラム / モバイル タブ切り替えレイアウト */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12 items-start">
        <section
          aria-label="GitHubリポジトリ画面"
          className={`xl:col-span-7 ${mobilePane === 'github' ? 'block' : 'hidden xl:block'}`}
        >
          <div key={activeTab} className="animate-tab-enter">
            {activeTab === 'code' && (
              <CodeTab
                repoState={repoState}
                onSaveFile={onSaveFile}
                onDeleteFile={onDeleteFile}
                onSwitchBranch={onSwitchBranch}
                onExecuteCommand={onExecuteCommand}
              />
            )}
            {activeTab === 'issues' && (
              <IssuesTab
                repoState={repoState}
                selectedIssueNumber={selectedIssueNumber}
                onSelectIssue={onSelectIssue}
                onCreateIssue={onCreateIssue}
                onCommentIssue={onCommentIssue}
                onToggleLabel={onToggleIssueLabel}
                onToggleAssignee={onToggleIssueAssignee}
                onCloseIssue={onCloseIssue}
                onReopenIssue={onReopenIssue}
                onJumpToPr={(prNum) => {
                  onSelectPr(prNum);
                  onChangeTab('pulls');
                }}
              />
            )}
            {activeTab === 'pulls' && (
              <PullRequestsTab
                repoState={repoState}
                role={role}
                selectedPrNumber={selectedPrNumber}
                onSelectPr={onSelectPr}
                onCreatePr={onCreatePr}
                onMergePr={onMergePr}
                onClosePr={onClosePr}
                onReopenPr={onReopenPr}
                onRequestChanges={onRequestChanges}
                onCommentPr={onCommentPr}
              />
            )}
            {activeTab === 'commits' && (
              <CommitsTab
                repoState={repoState}
                onInsertTerminalText={handleInsertTerminalText}
                onExecuteCommand={onExecuteCommand}
              />
            )}
          </div>
        </section>

        <aside
          aria-label="Git疑似ターミナル"
          className={`xl:col-span-5 xl:sticky xl:top-14 ${
            mobilePane === 'terminal' ? 'block' : 'hidden xl:block'
          }`}
        >
          <div className="xl:h-[calc(100vh-17rem)] xl:min-h-[380px] xl:max-h-[620px]">
            <TerminalPanel
              repoState={repoState}
              entries={terminalEntries}
              quickChips={quickChips}
              inputValue={terminalInput}
              onInputChange={setTerminalInput}
              inputRef={terminalInputRef}
              onExecuteCommand={onExecuteCommand}
              onClear={onClearTerminal}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}
