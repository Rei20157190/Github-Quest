import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bug,
  Check,
  ChevronDown,
  Code2,
  EyeOff,
  FileCode2,
  FileDiff,
  FilePlus2,
  GitBranch,
  RotateCcw,
  Save,
  Trash2,
} from 'lucide-react';
import {
  diffTrees,
  getCurrentBranch,
  getHeadCommitHash,
  getWorkingTreeStatus,
  hasConflictMarkers,
  shortHash,
  type GitRepoState,
} from '../git/index.ts';
import { UnifiedDiffViewer } from './UnifiedDiffViewer.tsx';

interface CodeTabProps {
  repoState: GitRepoState;
  onSaveFile: (filePath: string, content: string) => void;
  onDeleteFile: (filePath: string) => void;
  onSwitchBranch: (branchName: string) => void;
  onExecuteCommand?: (command: string) => void;
}

/**
 * コンフリクトマーカー（<<<<<<< / ======= / >>>>>>>）を一括解消する純粋関数。
 * 学習者が手動編集とワンクリック解消のどちらも選べるようにする。
 */
function resolveConflictMarkers(content: string, mode: 'ours' | 'theirs' | 'both'): string {
  const trailingNewline = content.endsWith('\n');
  const lines = content.replace(/\r\n/g, '\n').split('\n');
  if (trailingNewline && lines[lines.length - 1] === '') {
    lines.pop();
  }

  const out: string[] = [];
  let state: 'normal' | 'ours' | 'theirs' = 'normal';
  let oursBuf: string[] = [];
  let theirsBuf: string[] = [];

  for (const line of lines) {
    if (state === 'normal' && line.startsWith('<<<<<<<')) {
      state = 'ours';
      oursBuf = [];
      theirsBuf = [];
    } else if (state === 'ours' && line.trim() === '=======') {
      state = 'theirs';
    } else if (state === 'theirs' && line.startsWith('>>>>>>>')) {
      if (mode === 'ours') {
        out.push(...oursBuf);
      } else if (mode === 'theirs') {
        out.push(...theirsBuf);
      } else {
        out.push(...oursBuf, ...theirsBuf);
      }
      state = 'normal';
      oursBuf = [];
      theirsBuf = [];
    } else if (state === 'ours') {
      oursBuf.push(line);
    } else if (state === 'theirs') {
      theirsBuf.push(line);
    } else {
      out.push(line);
    }
  }

  if (state !== 'normal') {
    out.push(...oursBuf, ...theirsBuf);
  }

  return out.join('\n') + (trailingNewline ? '\n' : '');
}

/** GitHub の Code タブ（ブランチ選択・ファイル一覧・エディタ/HEAD差分切替・コンフリクトワンクリック解消補助） */
export function CodeTab({
  repoState,
  onSaveFile,
  onDeleteFile,
  onSwitchBranch,
  onExecuteCommand,
}: CodeTabProps) {
  const files = useMemo(() => Object.keys(repoState.workingDir).sort(), [repoState.workingDir]);
  const [selectedFile, setSelectedFile] = useState<string>(() => files[0] ?? '');
  const [draftRecord, setDraftRecord] = useState<{ key: string; content: string } | null>(null);
  const [savedNoticeKey, setSavedNoticeKey] = useState<string | null>(null);
  const [editorMode, setEditorMode] = useState<'edit' | 'diff'>('edit');
  const [branchMenuOpen, setBranchMenuOpen] = useState(false);
  const [creatingFile, setCreatingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');
  const [newFileError, setNewFileError] = useState<string | null>(null);

  const status = useMemo(() => getWorkingTreeStatus(repoState), [repoState]);
  const currentBranch = getCurrentBranch(repoState) ?? 'detached';
  const headHash = getHeadCommitHash(repoState);
  const headCommit = repoState.commits[headHash];
  const branchNames = Object.keys(repoState.branches).sort();
  const bisect = repoState.bisectState;

  // 選択中ファイルが存在しない場合やコンフリクト発生時は自動的に適切なファイルを選択
  const activeFile = useMemo(() => {
    if (selectedFile && repoState.workingDir[selectedFile] !== undefined) {
      return selectedFile;
    }
    if (status.conflicted.length > 0 && repoState.workingDir[status.conflicted[0]] !== undefined) {
      return status.conflicted[0];
    }
    return files[0] ?? '';
  }, [selectedFile, repoState.workingDir, status.conflicted, files]);

  const savedContent = activeFile ? (repoState.workingDir[activeFile] ?? '') : '';
  const syncKey = `${activeFile}::${savedContent}`;
  const draftContent = draftRecord?.key === syncKey ? draftRecord.content : savedContent;
  const justSaved = savedNoticeKey === syncKey;

  const setDraftContent = (content: string) => {
    setDraftRecord({ key: syncKey, content });
  };

  const isDirtyInEditor = draftContent !== savedContent;
  const activeIsConflicted = status.conflicted.includes(activeFile);
  const draftHasConflictMarkers = hasConflictMarkers(draftContent);

  // HEAD コミットと現在エディタ内容との差分を計算
  const activeHeadDiffs = useMemo(() => {
    if (!activeFile) return [];
    const headContent = headCommit?.tree[activeFile];
    const oldTree: Record<string, string> =
      headContent !== undefined ? { [activeFile]: headContent } : {};
    return diffTrees(oldTree, { [activeFile]: draftContent });
  }, [activeFile, headCommit, draftContent]);

  // ファイルごとのGit状態バッジを算出
  const getFileBadge = (filePath: string) => {
    if (status.conflicted.includes(filePath)) {
      return { text: '競合', cls: 'border-[#f85149]/50 bg-[#da3633]/25 text-[#ff7b72]' };
    }
    if (status.ignored.includes(filePath)) {
      return { text: '無視', cls: 'border-[#30363d] bg-[#21262d] text-[#8b949e]' };
    }
    if (status.untracked.includes(filePath)) {
      return { text: '未追跡', cls: 'border-[#d29922]/50 bg-[#d29922]/15 text-[#e3b341]' };
    }
    const isUnstaged = status.unstaged.some((item) => item.path === filePath);
    const isStaged = status.staged.some((item) => item.path === filePath);
    if (isStaged && isUnstaged) {
      return { text: '一部ステージ', cls: 'border-[#d29922]/50 bg-[#d29922]/15 text-[#e3b341]' };
    }
    if (isUnstaged) {
      return { text: '変更あり', cls: 'border-[#f0883e]/50 bg-[#f0883e]/15 text-[#f0883e]' };
    }
    if (isStaged) {
      return { text: 'ステージ済', cls: 'border-[#3fb950]/50 bg-[#238636]/20 text-[#56d364]' };
    }
    return null;
  };

  const handleSave = () => {
    if (!activeFile) return;
    const nextKey = `${activeFile}::${draftContent}`;
    onSaveFile(activeFile, draftContent);
    setDraftRecord(null);
    setSavedNoticeKey(nextKey);
    window.setTimeout(() => {
      setSavedNoticeKey((cur) => (cur === nextKey ? null : cur));
    }, 1800);
  };

  const handleCreateFile = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFileName.trim().replace(/^\/+/, '');
    if (!trimmed) {
      setNewFileError('ファイル名を入力してください。');
      return;
    }
    if (!/^[a-zA-Z0-9._/-]+$/.test(trimmed)) {
      setNewFileError('英数字・ドット・ハイフン・アンダースコア・スラッシュのみ使えます。');
      return;
    }
    if (repoState.workingDir[trimmed] !== undefined) {
      setNewFileError('同名のファイルがすでに存在します。');
      return;
    }
    onSaveFile(trimmed, `// ${trimmed}\n`);
    setSelectedFile(trimmed);
    setEditorMode('edit');
    setNewFileName('');
    setNewFileError(null);
    setCreatingFile(false);
  };

  const handleQuickResolve = (mode: 'ours' | 'theirs' | 'both') => {
    const resolved = resolveConflictMarkers(draftContent, mode);
    setDraftContent(resolved);
    setEditorMode('edit');
  };

  const lineCount = Math.max(1, draftContent.split('\n').length);

  return (
    <div className="space-y-3">
      {/* git bisect 二分探索ライブコントロールバー（ソースコードを見ながら即 good/bad 判定できる） */}
      {bisect && (
        <div
          id="code-bisect-banner"
          className="flex flex-wrap items-center justify-between gap-2.5 rounded-lg border border-[#d29922]/50 bg-[#d29922]/15 px-3.5 py-2.5 text-xs"
        >
          <div className="flex items-start gap-2">
            <Bug className="mt-0.5 h-4 w-4 shrink-0 text-[#f2cc60]" />
            <div>
              <div className="font-bold text-[#f2cc60]">
                {bisect.foundBadHash
                  ? `🎯 原因コミット特定完了: ${shortHash(bisect.foundBadHash)}`
                  : `BISECT 二分探索中（候補残り ${Math.max(0, bisect.candidates.length)} コミット）`}
              </div>
              <div className="text-[11px] text-[#e6edf3]">
                現在の調査対象:{' '}
                <code className="font-mono text-[#79c0ff]">{shortHash(headHash)}</code>
                {headCommit ? ` — ${headCommit.message}` : ''}
              </div>
            </div>
          </div>
          {onExecuteCommand && (
            <div className="flex flex-wrap items-center gap-1.5">
              {!bisect.foundBadHash && (
                <>
                  <button
                    id="code-bisect-good-btn"
                    type="button"
                    onClick={() => onExecuteCommand('git bisect good')}
                    className="rounded border border-[#3fb950]/50 bg-[#238636]/25 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#56d364] hover:bg-[#238636]/40 transition-colors"
                  >
                    bisect good
                  </button>
                  <button
                    id="code-bisect-bad-btn"
                    type="button"
                    onClick={() => onExecuteCommand('git bisect bad')}
                    className="rounded border border-[#f85149]/50 bg-[#da3633]/25 px-2.5 py-1 font-mono text-[11px] font-semibold text-[#ff7b72] hover:bg-[#da3633]/40 transition-colors"
                  >
                    bisect bad
                  </button>
                </>
              )}
              <button
                id="code-bisect-reset-btn"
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

      {/* ブランチ選択 & リポジトリ状態バー */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* ブランチドロップダウン */}
          <div className="relative">
            <button
              id="branch-selector-btn"
              type="button"
              onClick={() => setBranchMenuOpen((o) => !o)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-3 py-1.5 text-xs font-semibold text-[#e6edf3] hover:bg-[#30363d] transition-colors"
            >
              <GitBranch className="h-3.5 w-3.5 text-[#8b949e]" />
              <span className="font-mono">{currentBranch}</span>
              <ChevronDown className="h-3.5 w-3.5 text-[#8b949e]" />
            </button>
            {branchMenuOpen && (
              <>
                <div
                  className="fixed inset-0 z-10"
                  onClick={() => setBranchMenuOpen(false)}
                />
                <div className="absolute left-0 z-20 mt-1.5 w-60 rounded-lg border border-[#30363d] bg-[#161b22] shadow-xl">
                  <div className="border-b border-[#30363d] px-3 py-2 text-xs font-semibold text-[#e6edf3]">
                    ブランチを切り替え
                  </div>
                  <div className="max-h-56 overflow-y-auto py-1">
                    {branchNames.map((b) => (
                      <button
                        key={b}
                        type="button"
                        onClick={() => {
                          setBranchMenuOpen(false);
                          if (b !== currentBranch) {
                            onSwitchBranch(b);
                          }
                        }}
                        className="flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-xs text-[#e6edf3] hover:bg-[#1f6feb]/20"
                      >
                        <Check
                          className={`h-3.5 w-3.5 shrink-0 ${
                            b === currentBranch ? 'text-[#3fb950]' : 'opacity-0'
                          }`}
                        />
                        <span className="truncate">{b}</span>
                      </button>
                    ))}
                  </div>
                  <div className="border-t border-[#30363d] px-3 py-1.5 text-[11px] text-[#8b949e]">
                    新規作成: <code className="text-[#79c0ff]">git switch -c 名前</code>
                  </div>
                </div>
              </>
            )}
          </div>

          <span className="text-xs text-[#8b949e]">
            <strong className="text-[#e6edf3]">{branchNames.length}</strong> ブランチ
          </span>

          {Object.keys(repoState.tags).length > 0 && (
            <span className="rounded-full border border-[#388bfd]/40 bg-[#1f6feb]/15 px-2 py-0.5 font-mono text-[11px] text-[#79c0ff]">
              タグ {Object.keys(repoState.tags).length}件
            </span>
          )}

          {repoState.stashes.length > 0 && (
            <span
              title="git stash pop で退避した変更を復元できます"
              className="rounded-full border border-[#39c5cf]/50 bg-[#39c5cf]/15 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#56d4dd]"
            >
              Stash 退避中: {repoState.stashes.length}件
            </span>
          )}

          {status.ignored.length > 0 && (
            <span
              title={`.gitignore で無視中: ${status.ignored.join(', ')}`}
              className="inline-flex items-center gap-1 rounded-full border border-[#30363d] bg-[#161b22] px-2 py-0.5 font-mono text-[11px] text-[#8b949e]"
            >
              <EyeOff className="h-3 w-3" />
              無視中: {status.ignored.length}件
            </span>
          )}

          {/* ワーキングツリー状態ピル */}
          {status.conflicted.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#f85149]/50 bg-[#da3633]/20 px-2.5 py-0.5 text-[11px] font-semibold text-[#ff7b72]">
              <AlertTriangle className="h-3 w-3" />
              コンフリクト発生中（{status.conflicted.length}件）
            </span>
          ) : !status.isClean ? (
            <span className="rounded-full border border-[#d29922]/40 bg-[#d29922]/15 px-2.5 py-0.5 text-[11px] font-medium text-[#e3b341]">
              未コミット変更: ステージ {status.staged.length} / 未ステージ{' '}
              {status.unstaged.length + status.untracked.length}
            </span>
          ) : (
            <span className="rounded-full border border-[#30363d] bg-[#161b22] px-2.5 py-0.5 text-[11px] text-[#8b949e]">
              クリーンな状態
            </span>
          )}
        </div>

        <button
          id="new-file-btn"
          type="button"
          onClick={() => {
            setCreatingFile((v) => !v);
            setNewFileError(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1.5 text-xs font-medium text-[#e6edf3] hover:bg-[#30363d] transition-colors"
        >
          <FilePlus2 className="h-3.5 w-3.5 text-[#8b949e]" />
          <span>新規ファイル</span>
        </button>
      </div>

      {/* 新規ファイル作成フォーム */}
      {creatingFile && (
        <form
          onSubmit={handleCreateFile}
          className="rounded-lg border border-[#30363d] bg-[#161b22] p-3 space-y-2 animate-fade-slide-in"
        >
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={newFileName}
              onChange={(e) => setNewFileName(e.target.value)}
              placeholder="例: .gitignore または src/helper.ts"
              className="flex-1 min-w-[180px] rounded-md border border-[#30363d] bg-[#0d1117] px-2.5 py-1.5 font-mono text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
              autoFocus
            />
            <button
              type="submit"
              className="rounded-md bg-[#238636] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#2ea043] transition-colors"
            >
              作成
            </button>
            <button
              type="button"
              onClick={() => setCreatingFile(false)}
              className="rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1.5 text-xs text-[#8b949e] hover:text-[#e6edf3]"
            >
              キャンセル
            </button>
          </div>
          {newFileError && <p className="text-xs text-[#f85149]">{newFileError}</p>}
        </form>
      )}

      {/* 最新コミット情報バー（GitHubのファイルテーブル上部バー） */}
      {headCommit && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#30363d] bg-[#161b22] px-3.5 py-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[#21262d] border border-[#30363d] text-[10px] font-bold text-[#79c0ff]">
              {headCommit.author.slice(0, 1).toUpperCase()}
            </span>
            <span className="font-semibold text-[#e6edf3]">{headCommit.author}</span>
            <span className="truncate text-[#8b949e]">{headCommit.message}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2 font-mono text-[11px] text-[#8b949e]">
            <span className="rounded bg-[#0d1117] border border-[#30363d] px-1.5 py-0.5 text-[#79c0ff]">
              {shortHash(headCommit.hash)}
            </span>
          </div>
        </div>
      )}

      {/* ファイル一覧 + エディタ領域 */}
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        {/* ファイル一覧テーブル */}
        <div className="lg:col-span-4 rounded-lg border border-[#30363d] bg-[#161b22] overflow-hidden self-start">
          <div className="border-b border-[#30363d] px-3 py-2 text-xs font-semibold text-[#8b949e]">
            ファイル一覧（{files.length}）
          </div>
          <ul className="divide-y divide-[#21262d]">
            {files.map((file) => {
              const isSelected = file === activeFile;
              const badge = getFileBadge(file);
              return (
                <li key={file}>
                  <button
                    type="button"
                    onClick={() => setSelectedFile(file)}
                    className={`flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors ${
                      isSelected
                        ? 'bg-[#1f6feb]/15 text-[#e6edf3] font-semibold'
                        : 'text-[#c9d1d9] hover:bg-[#1c2128]'
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <FileCode2
                        className={`h-3.5 w-3.5 shrink-0 ${
                          isSelected ? 'text-[#58a6ff]' : 'text-[#8b949e]'
                        }`}
                      />
                      <span className="truncate font-mono">{file}</span>
                    </span>
                    {badge && (
                      <span
                        className={`shrink-0 rounded border px-1.5 py-0.5 text-[10px] font-semibold ${badge.cls}`}
                      >
                        {badge.text}
                      </span>
                    )}
                  </button>
                </li>
              );
            })}
            {files.length === 0 && (
              <li className="px-3 py-6 text-center text-xs text-[#8b949e]">
                ファイルがありません
              </li>
            )}
          </ul>
        </div>

        {/* ファイル編集エディタ / HEAD差分ビュー */}
        <div className="lg:col-span-8 rounded-lg border border-[#30363d] bg-[#0d1117] overflow-hidden flex flex-col">
          {/* エディタツールバー */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#30363d] bg-[#161b22] px-3 py-2">
            <div className="flex min-w-0 items-center gap-2">
              <FileCode2 className="h-4 w-4 shrink-0 text-[#8b949e]" />
              <span className="truncate font-mono text-xs font-semibold text-[#e6edf3]">
                {activeFile || 'ファイルを選択してください'}
              </span>
              {isDirtyInEditor && (
                <span className="rounded bg-[#d29922]/20 border border-[#d29922]/40 px-1.5 py-0.5 text-[10px] font-semibold text-[#e3b341]">
                  未保存
                </span>
              )}
              {justSaved && !isDirtyInEditor && (
                <span className="inline-flex items-center gap-1 rounded bg-[#238636]/20 border border-[#3fb950]/40 px-1.5 py-0.5 text-[10px] font-semibold text-[#56d364]">
                  <Check className="h-3 w-3" />
                  保存済み
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {/* エディタ / HEAD差分 切替ボタン */}
              {activeFile && (
                <div className="inline-flex rounded-md border border-[#30363d] bg-[#0d1117] p-0.5 text-[11px]">
                  <button
                    id="editor-mode-edit-btn"
                    type="button"
                    onClick={() => setEditorMode('edit')}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                      editorMode === 'edit'
                        ? 'bg-[#21262d] text-[#e6edf3]'
                        : 'text-[#8b949e] hover:text-[#e6edf3]'
                    }`}
                  >
                    <Code2 className="h-3 w-3" />
                    <span>編集</span>
                  </button>
                  <button
                    id="editor-mode-diff-btn"
                    type="button"
                    onClick={() => setEditorMode('diff')}
                    className={`inline-flex items-center gap-1 rounded px-2 py-0.5 font-medium transition-colors ${
                      editorMode === 'diff'
                        ? 'bg-[#21262d] text-[#79c0ff]'
                        : 'text-[#8b949e] hover:text-[#e6edf3]'
                    }`}
                  >
                    <FileDiff className="h-3 w-3" />
                    <span>HEAD差分</span>
                  </button>
                </div>
              )}

              {isDirtyInEditor && (
                <button
                  type="button"
                  onClick={() => setDraftContent(savedContent)}
                  title="保存前の内容に戻す"
                  className="inline-flex items-center gap-1 rounded-md border border-[#30363d] bg-[#21262d] px-2 py-1 text-xs text-[#8b949e] hover:text-[#e6edf3] transition-colors"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>元に戻す</span>
                </button>
              )}
              {activeFile && files.length > 1 && (
                <button
                  type="button"
                  onClick={() => onDeleteFile(activeFile)}
                  title="このファイルを削除"
                  className="inline-flex items-center rounded-md border border-[#30363d] bg-[#21262d] p-1 text-[#8b949e] hover:border-[#f85149]/50 hover:text-[#f85149] transition-colors"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                id="save-file-btn"
                type="button"
                disabled={!activeFile || !isDirtyInEditor}
                onClick={handleSave}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#238636] px-3 py-1 text-xs font-semibold text-white hover:bg-[#2ea043] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
              >
                <Save className="h-3.5 w-3.5" />
                <span>保存</span>
              </button>
            </div>
          </div>

          {/* コンフリクト解消ガイド＆ワンクリック補助バナー */}
          {(activeIsConflicted || draftHasConflictMarkers) && (
            <div
              className={`border-b px-3.5 py-2.5 text-xs ${
                draftHasConflictMarkers
                  ? 'border-[#f85149]/40 bg-[#da3633]/15 text-[#ffdcd7]'
                  : 'border-[#3fb950]/40 bg-[#238636]/15 text-[#aff5b4]'
              }`}
            >
              {draftHasConflictMarkers ? (
                <div className="space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 shrink-0 text-[#f85149] mt-0.5" />
                    <div>
                      <p className="font-semibold text-[#ff7b72]">
                        コンフリクトマーカー（&lt;&lt;&lt;&lt;&lt;&lt;&lt; / ======= / &gt;&gt;&gt;&gt;&gt;&gt;&gt;）が検出されました
                      </p>
                      <p className="mt-0.5 text-[#c9d1d9]">
                        下の補助ボタンまたは手動編集でマーカーを解消し、「保存」→ ターミナルで{' '}
                        <code className="rounded bg-[#0d1117] px-1 py-0.5 text-[#79c0ff]">
                          git add {activeFile}
                        </code>{' '}
                        →{' '}
                        <code className="rounded bg-[#0d1117] px-1 py-0.5 text-[#79c0ff]">
                          git commit -m &quot;merge: コンフリクトを解消&quot;
                        </code>{' '}
                        を実行してください。
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5 pl-6">
                    <span className="text-[11px] font-semibold text-[#ffdcd7]">クイック解消:</span>
                    <button
                      id="conflict-accept-ours-btn"
                      type="button"
                      onClick={() => handleQuickResolve('ours')}
                      className="rounded border border-[#388bfd]/50 bg-[#1f6feb]/20 px-2 py-0.5 text-[11px] font-semibold text-[#79c0ff] hover:bg-[#1f6feb]/30 transition-colors"
                    >
                      自分の変更を採用 (HEAD)
                    </button>
                    <button
                      id="conflict-accept-theirs-btn"
                      type="button"
                      onClick={() => handleQuickResolve('theirs')}
                      className="rounded border border-[#3fb950]/50 bg-[#238636]/20 px-2 py-0.5 text-[11px] font-semibold text-[#56d364] hover:bg-[#238636]/30 transition-colors"
                    >
                      相手の変更を採用 (incoming)
                    </button>
                    <button
                      id="conflict-accept-both-btn"
                      type="button"
                      onClick={() => handleQuickResolve('both')}
                      className="rounded border border-[#d29922]/50 bg-[#d29922]/20 px-2 py-0.5 text-[11px] font-semibold text-[#f2cc60] hover:bg-[#d29922]/30 transition-colors"
                    >
                      両方を残して統合
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center gap-2">
                  <Check className="h-4 w-4 shrink-0 text-[#3fb950]" />
                  <span>
                    コンフリクトマーカーは解消されています。{isDirtyInEditor ? '「保存」を押してから' : ''}
                    ターミナルで <code className="rounded bg-[#0d1117] px-1 py-0.5 text-[#79c0ff]">git add {activeFile}</code> を実行してください。
                  </span>
                </div>
              )}
            </div>
          )}

          {/* エディタ本体 OR HEAD差分ビュー */}
          {activeFile ? (
            editorMode === 'diff' ? (
              <div className="min-h-[280px] max-h-[460px] overflow-auto p-3">
                <UnifiedDiffViewer
                  diffs={activeHeadDiffs}
                  emptyMessage="最新コミット（HEAD）からの変更差分はありません。"
                />
              </div>
            ) : (
              <div className="relative flex min-h-[280px] max-h-[460px] overflow-auto bg-[#0d1117] font-mono text-xs leading-6">
                <div
                  aria-hidden="true"
                  className="select-none border-r border-[#21262d] bg-[#0d1117] px-3 py-3 text-right text-[#6e7681] shrink-0"
                >
                  {Array.from({ length: lineCount }, (_, i) => (
                    <div key={i}>{i + 1}</div>
                  ))}
                </div>
                <textarea
                  id="code-editor-textarea"
                  aria-label={`${activeFile} のコードエディタ`}
                  value={draftContent}
                  onChange={(e) => setDraftContent(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
                      e.preventDefault();
                      if (isDirtyInEditor) handleSave();
                      return;
                    }
                    if (e.key === 'Tab') {
                      e.preventDefault();
                      const el = e.currentTarget;
                      const start = el.selectionStart;
                      const end = el.selectionEnd;
                      const nextVal =
                        draftContent.slice(0, start) + '  ' + draftContent.slice(end);
                      setDraftContent(nextVal);
                      requestAnimationFrame(() => {
                        el.selectionStart = el.selectionEnd = start + 2;
                      });
                    }
                  }}
                  spellCheck={false}
                  className="w-full min-h-[280px] resize-none bg-transparent p-3 font-mono text-xs leading-6 text-[#e6edf3] focus:outline-none whitespace-pre overflow-x-auto"
                  rows={Math.max(12, lineCount + 1)}
                />
              </div>
            )
          ) : (
            <div className="p-8 text-center text-xs text-[#8b949e]">
              左の一覧からファイルを選択して編集してください。
            </div>
          )}

          {/* エディタフッターヒント */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#21262d] bg-[#161b22] px-3 py-1.5 text-[11px] text-[#8b949e]">
            <span>{lineCount} 行 · UTF-8</span>
            <span>Ctrl / Cmd + S で保存 · 保存後はターミナルで git add / git commit</span>
          </div>
        </div>
      </div>
    </div>
  );
}
