import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Award, BookOpen, GitBranch, Star } from 'lucide-react';
import { CampaignMap } from './components/CampaignMap.tsx';
import { CommandGuideModal } from './components/CommandGuideModal.tsx';
import { MissionPanel } from './components/MissionPanel.tsx';
import {
  RepositoryWorkspace,
  type RepoMainTab,
} from './components/RepositoryWorkspace.tsx';
import { StageClearModal } from './components/StageClearModal.tsx';
import type { TerminalEntry } from './components/TerminalPanel.tsx';
import { ToastContainer, type ToastItem } from './components/ToastContainer.tsx';
import {
  clearProgressStorage,
  createEmptyProgress,
  getRankInfo,
  getTotalStars,
  getTotalXp,
  loadProgress,
  recordStageClear,
  saveProgress,
  type AchievementStatus,
  type PlayerProgress,
} from './game/progression.ts';
import { ROLE_META } from './game/roles.ts';
import {
  clearAllStageSessionMeta,
  clearStageSessionMeta,
  loadStageSessionMeta,
  saveStageSessionMeta,
} from './game/stageSessionStorage.ts';
import {
  getStageById,
  STAGES,
  type BotEventResult,
  type StageDefinition,
  type StageRuntimeFlags,
} from './game/stages.ts';
import {
  addPullRequestReview,
  clearAllRepoStatesFromStorage,
  clearRepoStateFromStorage,
  closePullRequest,
  createPullRequest,
  deleteWorkingFile,
  executeCommand,
  getCurrentBranch,
  loadRepoStateFromStorage,
  mergePullRequest,
  reopenPullRequest,
  saveRepoStateToStorage,
  writeWorkingFile,
  type GitRepoState,
} from './git/index.ts';

interface ActiveStageSession {
  stageId: string;
  repoState: GitRepoState;
  runtime: StageRuntimeFlags;
  hintsUsed: number;
  revealedHints: number;
  commandsCount: number;
  clearedInSession: boolean;
}

interface ClearModalInfo {
  stage: StageDefinition;
  stars: 1 | 2 | 3;
  xpGainedNow: number;
  commandsCount: number;
  newlyUnlockedAchievements: AchievementStatus[];
}

/** ステージ起動時の初期ターミナルメッセージを構築する */
function buildStageWelcomeEntries(stage: StageDefinition): TerminalEntry[] {
  const roleInfo = ROLE_META[stage.role];
  return [
    {
      id: `welcome-${stage.id}`,
      lines: [
        {
          text: `=== STAGE ${stage.code}: ${stage.title} (${roleInfo.label}) ===`,
          tone: 'info',
        },
        {
          text: `リポジトリ: ${stage.repoName} | "help" でコマンド一覧、"git status" で現在状態を確認できます。`,
          tone: 'muted',
        },
      ],
    },
  ];
}

/**
 * GitRole Quest メインアプリケーション。
 * 全5ワールド（15ステージ）・GitHub風ワークスペース・Botイベント・実績・コマンド図鑑を統合する。
 */
export default function App() {
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [session, setSession] = useState<ActiveStageSession | null>(null);
  const [activeTab, setActiveTab] = useState<RepoMainTab>('code');
  const [selectedPrNumber, setSelectedPrNumber] = useState<number | null>(null);
  const [terminalEntries, setTerminalEntries] = useState<TerminalEntry[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isBotBusy, setIsBotBusy] = useState(false);
  const [clearModal, setClearModal] = useState<ClearModalInfo | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  const botTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);
  const progressRef = useRef<PlayerProgress>(progress);
  const sessionRef = useRef<ActiveStageSession | null>(session);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  const cancelPendingBot = useCallback(() => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setIsBotBusy(false);
  }, []);

  useEffect(() => () => cancelPendingBot(), [cancelPendingBot]);

  const pushToasts = useCallback((items: BotEventResult['notifications']) => {
    if (items.length === 0) return;
    const created: ToastItem[] = items.map((n) => {
      toastSeqRef.current += 1;
      return { ...n, id: `toast-${toastSeqRef.current}` };
    });
    setToasts((prev) => [...prev, ...created]);
    for (const t of created) {
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((item) => item.id !== t.id));
      }, 6500);
    }
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const appendTerminalEntry = useCallback((entry: Omit<TerminalEntry, 'id'>) => {
    setTerminalEntries((prev) => [
      ...prev,
      {
        ...entry,
        id: `term-${Date.now()}-${prev.length}-${Math.random().toString(36).slice(2, 6)}`,
      },
    ]);
  }, []);

  /** セッション状態を更新し、localStorage保存および自動クリア判定を実行する */
  const commitSessionUpdate = useCallback(
    (
      stage: StageDefinition,
      nextRepo: GitRepoState,
      nextRuntime: StageRuntimeFlags,
      hintsUsed: number,
      revealedHints: number,
      commandsCount: number,
      alreadyClearedInSession: boolean,
    ) => {
      saveRepoStateToStorage(stage.id, nextRepo);
      saveStageSessionMeta(stage.id, {
        runtime: nextRuntime,
        hintsUsed,
        revealedHints,
        commandsCount,
      });

      const evalResult = stage.evaluate(nextRepo, nextRuntime);
      const shouldTriggerClear = evalResult.isCleared && !alreadyClearedInSession;

      const nextSession: ActiveStageSession = {
        stageId: stage.id,
        repoState: nextRepo,
        runtime: nextRuntime,
        hintsUsed,
        revealedHints,
        commandsCount,
        clearedInSession: alreadyClearedInSession || evalResult.isCleared,
      };
      sessionRef.current = nextSession;
      setSession(nextSession);

      if (shouldTriggerClear) {
        const outcome = recordStageClear(
          progressRef.current,
          stage.id,
          stage.xpReward,
          hintsUsed,
          commandsCount,
        );
        progressRef.current = outcome.next;
        saveProgress(outcome.next);
        setProgress(outcome.next);
        setClearModal({
          stage,
          stars: outcome.stars,
          xpGainedNow: outcome.xpGainedNow,
          commandsCount,
          newlyUnlockedAchievements: outcome.newlyUnlockedAchievements,
        });
      }
    },
    [],
  );

  /** Botイベント結果を自然なディレイ付きで適用する */
  const scheduleBotEvent = useCallback(
    (stage: StageDefinition, botResult: BotEventResult | null) => {
      if (!botResult) return;
      cancelPendingBot();
      setIsBotBusy(true);
      botTimerRef.current = window.setTimeout(() => {
        botTimerRef.current = null;
        setIsBotBusy(false);

        const current = sessionRef.current;
        if (!current || current.stageId !== stage.id) return;

        commitSessionUpdate(
          stage,
          botResult.state,
          botResult.runtime,
          current.hintsUsed,
          current.revealedHints,
          current.commandsCount,
          current.clearedInSession,
        );

        pushToasts(botResult.notifications);
        if (botResult.terminalLines && botResult.terminalLines.length > 0) {
          appendTerminalEntry({ lines: botResult.terminalLines });
        }
        if (botResult.switchTab) {
          setActiveTab(botResult.switchTab);
        }
        if (botResult.focusPrNumber !== undefined) {
          setSelectedPrNumber(botResult.focusPrNumber);
        }
      }, 550);
    },
    [cancelPendingBot, commitSessionUpdate, pushToasts, appendTerminalEntry],
  );

  /** ステージ開始（進行中データがあれば復元、すでにクリア済みなら新品から再挑戦） */
  const openStage = useCallback(
    (stageId: string, forceFresh = false) => {
      const stage = getStageById(stageId);
      if (!stage) return;
      cancelPendingBot();
      setClearModal(null);

      let initialRepo: GitRepoState | null = forceFresh ? null : loadRepoStateFromStorage(stageId);
      let savedMeta = forceFresh ? null : loadStageSessionMeta(stageId);

      if (initialRepo && stage.evaluate(initialRepo, savedMeta?.runtime ?? {}).isCleared) {
        initialRepo = null;
        savedMeta = null;
        clearRepoStateFromStorage(stageId);
        clearStageSessionMeta(stageId);
      }

      const repoState = initialRepo ?? stage.createInitialState();
      const runtime = savedMeta?.runtime ?? {};
      const hintsUsed = savedMeta?.hintsUsed ?? 0;
      const revealedHints = savedMeta?.revealedHints ?? 0;
      const commandsCount = savedMeta?.commandsCount ?? 0;

      saveRepoStateToStorage(stageId, repoState);
      saveStageSessionMeta(stageId, { runtime, hintsUsed, revealedHints, commandsCount });

      const nextSession: ActiveStageSession = {
        stageId,
        repoState,
        runtime,
        hintsUsed,
        revealedHints,
        commandsCount,
        clearedInSession: false,
      };
      sessionRef.current = nextSession;
      setSession(nextSession);
      setActiveTab(stage.defaultTab);
      setSelectedPrNumber(null);
      setTerminalEntries(buildStageWelcomeEntries(stage));
      window.scrollTo({ top: 0, behavior: 'instant' });
    },
    [cancelPendingBot],
  );

  const activeStage = useMemo(
    () => (session ? getStageById(session.stageId) ?? null : null),
    [session],
  );

  const activeEvaluation = useMemo(() => {
    if (!session || !activeStage) return null;
    return activeStage.evaluate(session.repoState, session.runtime);
  }, [session, activeStage]);

  const quickChips = useMemo(() => {
    if (!session || !activeStage) return [];
    return activeStage.getQuickChips(session.repoState, session.runtime);
  }, [session, activeStage]);

  /* ------------------------------------------------------------------------
   * ワークスペース操作ハンドラ
   * ------------------------------------------------------------------------ */

  const handleExecuteCommand = useCallback(
    (command: string) => {
      if (!session || !activeStage) return;
      const currentBranch = getCurrentBranch(session.repoState) ?? 'detached';
      const prompt = `you@gitrole:~/${session.repoState.repoName} (${currentBranch})$`;
      const result = executeCommand(session.repoState, command);

      if (result.clearTerminal) {
        setTerminalEntries([]);
        return;
      }

      appendTerminalEntry({ prompt, command, lines: result.lines });
      const nextCommandsCount = session.commandsCount + 1;

      commitSessionUpdate(
        activeStage,
        result.state,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        nextCommandsCount,
        session.clearedInSession,
      );

      if (activeStage.onCommandExecuted) {
        const botRes = activeStage.onCommandExecuted(result.state, session.runtime, result);
        scheduleBotEvent(activeStage, botRes);
      }
    },
    [session, activeStage, appendTerminalEntry, commitSessionUpdate, scheduleBotEvent],
  );

  const handleSaveFile = useCallback(
    (filePath: string, content: string) => {
      if (!session || !activeStage) return;
      const nextRepo = writeWorkingFile(session.repoState, filePath, content);
      commitSessionUpdate(
        activeStage,
        nextRepo,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        session.commandsCount,
        session.clearedInSession,
      );
      appendTerminalEntry({
        lines: [{ text: `ファイルを保存しました: ${filePath}`, tone: 'muted' }],
      });
    },
    [session, activeStage, commitSessionUpdate, appendTerminalEntry],
  );

  const handleDeleteFile = useCallback(
    (filePath: string) => {
      if (!session || !activeStage) return;
      const nextRepo = deleteWorkingFile(session.repoState, filePath);
      commitSessionUpdate(
        activeStage,
        nextRepo,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        session.commandsCount,
        session.clearedInSession,
      );
      appendTerminalEntry({
        lines: [{ text: `ファイルを削除しました: ${filePath}`, tone: 'warning' }],
      });
    },
    [session, activeStage, commitSessionUpdate, appendTerminalEntry],
  );

  const handleSwitchBranch = useCallback(
    (branchName: string) => {
      handleExecuteCommand(`git switch ${branchName}`);
    },
    [handleExecuteCommand],
  );

  const handleCreatePr = useCallback(
    (params: { title: string; description: string; baseBranch: string; headBranch: string }) => {
      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = createPullRequest(session.repoState, { ...params, author: 'you' });
      if (!res.ok) return { ok: false, error: res.error };

      commitSessionUpdate(
        activeStage,
        res.state,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        session.commandsCount,
        session.clearedInSession,
      );
      appendTerminalEntry({
        lines: [
          {
            text: `Pull Request #${res.pr.number} を作成しました: ${res.pr.title} (${res.pr.baseBranch} ← ${res.pr.headBranch})`,
            tone: 'info',
          },
        ],
      });

      if (activeStage.onPrCreated) {
        const botRes = activeStage.onPrCreated(res.state, session.runtime, res.pr.number);
        scheduleBotEvent(activeStage, botRes);
      }

      return { ok: true, prNumber: res.pr.number };
    },
    [session, activeStage, commitSessionUpdate, appendTerminalEntry, scheduleBotEvent],
  );

  const handleMergePr = useCallback(
    (prNumber: number) => {
      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };

      if (activeStage.beforeMergeGuard) {
        const guard = activeStage.beforeMergeGuard(session.repoState, prNumber);
        if (!guard.allowed) {
          pushToasts([
            {
              title: '危険なマージをブロックしました',
              body: guard.reason ?? '問題が検出されました。',
              tone: 'danger',
            },
          ]);
          return { ok: false, error: guard.reason };
        }
      }

      const roleLabel = ROLE_META[activeStage.role].shortLabel;
      const res = mergePullRequest(session.repoState, prNumber, 'you', roleLabel);
      if (!res.ok) return { ok: false, error: res.error };

      commitSessionUpdate(
        activeStage,
        res.state,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        session.commandsCount,
        session.clearedInSession,
      );
      appendTerminalEntry({
        lines: [
          {
            text: `Pull Request #${prNumber} を ${res.pr.baseBranch} へマージしました！`,
            tone: 'success',
          },
        ],
      });

      return { ok: true };
    },
    [session, activeStage, commitSessionUpdate, appendTerminalEntry, pushToasts],
  );

  const handleClosePr = useCallback(
    (prNumber: number) => {
      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const roleLabel = ROLE_META[activeStage.role].shortLabel;
      const res = closePullRequest(
        session.repoState,
        prNumber,
        'you',
        roleLabel,
        '管理者判断によりこの Pull Request をクローズしました。',
      );
      if (!res.ok) return { ok: false, error: res.error };

      commitSessionUpdate(
        activeStage,
        res.state,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        session.commandsCount,
        session.clearedInSession,
      );
      appendTerminalEntry({
        lines: [{ text: `Pull Request #${prNumber} をクローズしました。`, tone: 'warning' }],
      });
      return { ok: true };
    },
    [session, activeStage, commitSessionUpdate, appendTerminalEntry],
  );

  const handleReopenPr = useCallback(
    (prNumber: number) => {
      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const roleLabel = ROLE_META[activeStage.role].shortLabel;
      const res = reopenPullRequest(session.repoState, prNumber, 'you', roleLabel);
      if (!res.ok) return { ok: false, error: res.error };

      commitSessionUpdate(
        activeStage,
        res.state,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        session.commandsCount,
        session.clearedInSession,
      );
      return { ok: true };
    },
    [session, activeStage, commitSessionUpdate],
  );

  const handleRequestChanges = useCallback(
    (prNumber: number, comment: string) => {
      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = addPullRequestReview(session.repoState, prNumber, {
        author: 'you',
        authorRole: '管理者',
        reviewState: 'changes_requested',
        body: comment,
      });
      if (!res.ok) return { ok: false, error: res.error };

      commitSessionUpdate(
        activeStage,
        res.state,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        session.commandsCount,
        session.clearedInSession,
      );
      appendTerminalEntry({
        lines: [{ text: `PR #${prNumber} へ Request changes を送信しました。`, tone: 'warning' }],
      });

      if (activeStage.onPrReviewed) {
        const botRes = activeStage.onPrReviewed(
          res.state,
          session.runtime,
          prNumber,
          'changes_requested',
        );
        scheduleBotEvent(activeStage, botRes);
      }

      return { ok: true };
    },
    [session, activeStage, commitSessionUpdate, appendTerminalEntry, scheduleBotEvent],
  );

  const handleCommentPr = useCallback(
    (prNumber: number, comment: string) => {
      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = addPullRequestReview(session.repoState, prNumber, {
        author: 'you',
        authorRole: ROLE_META[activeStage.role].shortLabel,
        body: comment,
      });
      if (!res.ok) return { ok: false, error: res.error };
      commitSessionUpdate(
        activeStage,
        res.state,
        session.runtime,
        session.hintsUsed,
        session.revealedHints,
        session.commandsCount,
        session.clearedInSession,
      );
      return { ok: true };
    },
    [session, activeStage, commitSessionUpdate],
  );

  const handleRevealNextHint = useCallback(() => {
    if (!session || !activeStage) return;
    if (session.revealedHints >= activeStage.hints.length) return;
    const nextRevealed = session.revealedHints + 1;
    const nextHintsUsed = session.hintsUsed + 1;
    saveStageSessionMeta(activeStage.id, {
      runtime: session.runtime,
      hintsUsed: nextHintsUsed,
      revealedHints: nextRevealed,
      commandsCount: session.commandsCount,
    });
    const nextSession = {
      ...session,
      hintsUsed: nextHintsUsed,
      revealedHints: nextRevealed,
    };
    sessionRef.current = nextSession;
    setSession(nextSession);
  }, [session, activeStage]);

  const handleResetStage = useCallback(() => {
    if (!activeStage) return;
    clearRepoStateFromStorage(activeStage.id);
    clearStageSessionMeta(activeStage.id);
    openStage(activeStage.id, true);
    pushToasts([
      {
        title: 'ステージをリセットしました',
        body: `STAGE ${activeStage.code} を初期状態に戻しました。`,
        tone: 'info',
      },
    ]);
  }, [activeStage, openStage, pushToasts]);

  const handleToggleUnlockAll = useCallback(() => {
    setProgress((prev) => {
      const next = { ...prev, unlockAll: !prev.unlockAll };
      saveProgress(next);
      return next;
    });
  }, []);

  const handleResetAllProgress = useCallback(() => {
    clearProgressStorage();
    clearAllRepoStatesFromStorage();
    clearAllStageSessionMeta();
    const empty = createEmptyProgress();
    progressRef.current = empty;
    setProgress(empty);
    pushToasts([
      {
        title: 'データを初期化しました',
        body: 'すべての進捗・XP・実績・リポジトリ保存状態をリセットしました。',
        tone: 'info',
      },
    ]);
  }, [pushToasts]);

  const totalXp = getTotalXp(progress);
  const totalStars = getTotalStars(progress);
  const rank = getRankInfo(totalXp);

  const nextStage = useMemo(() => {
    if (!clearModal) return null;
    const idx = STAGES.findIndex((s) => s.id === clearModal.stage.id);
    return idx >= 0 && idx + 1 < STAGES.length ? STAGES[idx + 1] : null;
  }, [clearModal]);

  return (
    <div className="min-h-screen bg-[#0d1117] text-[#e6edf3]">
      {/* グローバル上部ヘッダー（GitHub Dark準拠 #010409） */}
      <header className="sticky top-0 z-30 border-b border-[#30363d] bg-[#010409]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            {session && (
              <button
                id="back-to-map-btn"
                type="button"
                onClick={() => {
                  cancelPendingBot();
                  setClearModal(null);
                  setSession(null);
                }}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#161b22] px-2.5 py-1 text-xs font-medium text-[#c9d1d9] hover:border-[#58a6ff] hover:text-[#e6edf3] transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>マップへ戻る</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                cancelPendingBot();
                setClearModal(null);
                setSession(null);
              }}
              className="flex items-center gap-2 text-left"
            >
              <GitBranch className="h-5 w-5 text-[#58a6ff]" />
              <span className="text-sm sm:text-base font-bold tracking-tight text-[#e6edf3]">
                GitRole Quest
              </span>
            </button>
          </div>

          {/* コマンド図鑑 & プレイヤーランク常時ステータス */}
          <div className="flex items-center gap-2 text-xs">
            <button
              id="header-command-guide-btn"
              type="button"
              onClick={() => setGuideOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-full border border-[#30363d] bg-[#161b22] px-2.5 py-1 text-[#79c0ff] hover:border-[#58a6ff] transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">コマンド図鑑</span>
            </button>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#30363d] bg-[#161b22] px-3 py-1">
              <Award className="h-3.5 w-3.5 text-[#e3b341]" />
              <span className="font-semibold text-[#e6edf3]">
                Lv.{rank.level} {rank.title}
              </span>
              <span className="hidden md:inline font-mono text-[#58a6ff]">· {totalXp} XP</span>
            </div>
            <div className="inline-flex items-center gap-1 rounded-full border border-[#30363d] bg-[#161b22] px-2.5 py-1 font-mono text-[#e6edf3]">
              <Star className="h-3.5 w-3.5 fill-[#e3b341] text-[#e3b341]" />
              <span>
                {totalStars}/{STAGES.length * 3}
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* メイン領域: ワールド別キャンペーンマップ OR ステージワークスペース */}
      {!session || !activeStage || !activeEvaluation ? (
        <main>
          <CampaignMap
            progress={progress}
            onSelectStage={(id) => openStage(id)}
            onToggleUnlockAll={handleToggleUnlockAll}
            onResetAllProgress={handleResetAllProgress}
            onOpenCommandGuide={() => setGuideOpen(true)}
          />
        </main>
      ) : (
        <main className="mx-auto max-w-[1440px] p-3 sm:p-4">
          <RepositoryWorkspace
            repoState={session.repoState}
            role={activeStage.role}
            activeTab={activeTab}
            onChangeTab={setActiveTab}
            selectedPrNumber={selectedPrNumber}
            onSelectPr={setSelectedPrNumber}
            terminalEntries={terminalEntries}
            quickChips={quickChips}
            onExecuteCommand={handleExecuteCommand}
            onClearTerminal={() => setTerminalEntries([])}
            onSaveFile={handleSaveFile}
            onDeleteFile={handleDeleteFile}
            onSwitchBranch={handleSwitchBranch}
            onCreatePr={handleCreatePr}
            onMergePr={handleMergePr}
            onClosePr={handleClosePr}
            onReopenPr={handleReopenPr}
            onRequestChanges={handleRequestChanges}
            onCommentPr={handleCommentPr}
            missionBanner={
              <MissionPanel
                stage={activeStage}
                evaluation={activeEvaluation}
                revealedHints={session.revealedHints}
                hintsUsed={session.hintsUsed}
                commandsCount={session.commandsCount}
                isBotBusy={isBotBusy}
                onRevealNextHint={handleRevealNextHint}
                onResetStage={handleResetStage}
              />
            }
          />
        </main>
      )}

      {/* クリアリザルトモーダル */}
      {clearModal && (
        <StageClearModal
          stage={clearModal.stage}
          nextStageCode={nextStage?.code}
          stars={clearModal.stars}
          xpGainedNow={clearModal.xpGainedNow}
          commandsCount={clearModal.commandsCount}
          totalXp={totalXp}
          rank={rank}
          newlyUnlockedAchievements={clearModal.newlyUnlockedAchievements}
          hasNextStage={Boolean(nextStage)}
          onNextStage={() => {
            if (nextStage) {
              openStage(nextStage.id);
            }
          }}
          onBackToMap={() => {
            cancelPendingBot();
            setClearModal(null);
            setSession(null);
          }}
          onClose={() => setClearModal(null)}
        />
      )}

      {/* Gitコマンド図鑑モーダル */}
      {guideOpen && <CommandGuideModal onClose={() => setGuideOpen(false)} />}

      {/* Botイベント通知トースト */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
