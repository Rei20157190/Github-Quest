import { useCallback, useMemo, useState } from 'react';
import { GitBranch } from 'lucide-react';
import {
  RepositoryWorkspace,
  type RepoMainTab,
} from './components/RepositoryWorkspace.tsx';
import type { QuickCommandChip, TerminalEntry } from './components/TerminalPanel.tsx';
import {
  addPullRequestReview,
  createInitialRepo,
  createPullRequest,
  deleteWorkingFile,
  executeCommand,
  getCurrentBranch,
  mergePullRequest,
  writeWorkingFile,
  type GitRepoState,
} from './git/index.ts';

/**
 * GitHub風ワークスペースの動作確認用シェル。
 * 次のコミットでキャンペーンマップと全5ステージ・Botイベントを統合する。
 */
export default function App() {
  const [repoState, setRepoState] = useState<GitRepoState>(() =>
    createInitialRepo({
      repoName: 'gitrole-sandbox',
      files: {
        'README.md': '# GitRole Quest\n\nGit操作のサンドボックスリポジトリです。\n',
        'app.ts': 'export function greet(name: string): string {\n  return `こんにちは、${name}さん`;\n}\n',
      },
    }),
  );
  const [activeTab, setActiveTab] = useState<RepoMainTab>('code');
  const [selectedPrNumber, setSelectedPrNumber] = useState<number | null>(null);
  const [entries, setEntries] = useState<TerminalEntry[]>([
    {
      id: 'welcome',
      lines: [
        { text: 'GitRole Quest 疑似ターミナルへようこそ。"help" でコマンド一覧を表示します。', tone: 'info' },
      ],
    },
  ]);

  const appendEntry = useCallback((entry: Omit<TerminalEntry, 'id'>) => {
    setEntries((prev) => [...prev, { ...entry, id: `term-${Date.now()}-${prev.length}` }]);
  }, []);

  const handleExecuteCommand = useCallback(
    (command: string) => {
      const currentBranch = getCurrentBranch(repoState) ?? 'detached';
      const prompt = `you@gitrole:~/${repoState.repoName} (${currentBranch})$`;
      const result = executeCommand(repoState, command);
      if (result.clearTerminal) {
        setEntries([]);
        return;
      }
      setRepoState(result.state);
      appendEntry({ prompt, command, lines: result.lines });
    },
    [repoState, appendEntry],
  );

  const handleSaveFile = useCallback(
    (filePath: string, content: string) => {
      setRepoState((prev) => writeWorkingFile(prev, filePath, content));
      appendEntry({
        lines: [{ text: `ファイルを保存しました: ${filePath}`, tone: 'muted' }],
      });
    },
    [appendEntry],
  );

  const handleDeleteFile = useCallback(
    (filePath: string) => {
      setRepoState((prev) => deleteWorkingFile(prev, filePath));
      appendEntry({
        lines: [{ text: `ファイルを削除しました: ${filePath}`, tone: 'warning' }],
      });
    },
    [appendEntry],
  );

  const handleSwitchBranch = useCallback(
    (branchName: string) => {
      handleExecuteCommand(`git switch ${branchName}`);
    },
    [handleExecuteCommand],
  );

  const handleCreatePr = useCallback(
    (params: { title: string; description: string; baseBranch: string; headBranch: string }) => {
      const res = createPullRequest(repoState, { ...params, author: 'you' });
      if (!res.ok) return { ok: false, error: res.error };
      setRepoState(res.state);
      return { ok: true, prNumber: res.pr.number };
    },
    [repoState],
  );

  const handleMergePr = useCallback(
    (prNumber: number) => {
      const res = mergePullRequest(repoState, prNumber, 'you', '個人');
      if (!res.ok) return { ok: false, error: res.error };
      setRepoState(res.state);
      return { ok: true };
    },
    [repoState],
  );

  const handleRequestChanges = useCallback(
    (prNumber: number, comment: string) => {
      const res = addPullRequestReview(repoState, prNumber, {
        author: 'you',
        authorRole: '管理者',
        reviewState: 'changes_requested',
        body: comment,
      });
      if (!res.ok) return { ok: false, error: res.error };
      setRepoState(res.state);
      return { ok: true };
    },
    [repoState],
  );

  const handleCommentPr = useCallback(
    (prNumber: number, comment: string) => {
      const res = addPullRequestReview(repoState, prNumber, {
        author: 'you',
        authorRole: 'あなた',
        body: comment,
      });
      if (!res.ok) return { ok: false, error: res.error };
      setRepoState(res.state);
      return { ok: true };
    },
    [repoState],
  );

  const quickChips: QuickCommandChip[] = useMemo(
    () => [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m ""', command: 'git commit -m ""', executeImmediately: false },
      { label: 'git diff', command: 'git diff', executeImmediately: true },
      { label: 'git log --oneline', command: 'git log --oneline --all', executeImmediately: true },
    ],
    [],
  );

  return (
    <div className="min-h-screen bg-[#0d1117] text-[#e6edf3]">
      <header className="border-b border-[#30363d] bg-[#010409] px-4 py-3">
        <div className="mx-auto flex max-w-[1440px] items-center gap-2.5">
          <GitBranch className="h-5 w-5 text-[#58a6ff]" />
          <h1 className="text-base font-bold tracking-tight">GitRole Quest</h1>
        </div>
      </header>
      <main className="mx-auto max-w-[1440px] p-4">
        <RepositoryWorkspace
          repoState={repoState}
          role="solo"
          activeTab={activeTab}
          onChangeTab={setActiveTab}
          selectedPrNumber={selectedPrNumber}
          onSelectPr={setSelectedPrNumber}
          terminalEntries={entries}
          quickChips={quickChips}
          onExecuteCommand={handleExecuteCommand}
          onClearTerminal={() => setEntries([])}
          onSaveFile={handleSaveFile}
          onDeleteFile={handleDeleteFile}
          onSwitchBranch={handleSwitchBranch}
          onCreatePr={handleCreatePr}
          onMergePr={handleMergePr}
          onRequestChanges={handleRequestChanges}
          onCommentPr={handleCommentPr}
        />
      </main>
    </div>
  );
}
