import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Award, BookOpen, FlaskConical, GitBranch, Star } from 'lucide-react';
import { CampaignMap } from './components/CampaignMap.tsx';
import { CommandGuideModal } from './components/CommandGuideModal.tsx';
import { MissionPanel } from './components/MissionPanel.tsx';
import type { MergeStrategy } from './components/PullRequestsTab.tsx';
import {
  RepositoryWorkspace,
  type RepoMainTab,
} from './components/RepositoryWorkspace.tsx';
import { SandboxBanner } from './components/SandboxBanner.tsx';
import { ScreenTransitionOverlay } from './components/ScreenTransitionOverlay.tsx';
import { SpotlightTutorial } from './components/SpotlightTutorial.tsx';
import { StageBriefingModal } from './components/StageBriefingModal.tsx';
import { StageClearModal } from './components/StageClearModal.tsx';
import type { TerminalEntry } from './components/TerminalPanel.tsx';
import { ToastContainer, type ToastItem } from './components/ToastContainer.tsx';
import { pickTransitionTip, type DevTip } from './game/devTips.ts';
import {
  clearProgressStorage,
  createEmptyProgress,
  getRankInfo,
  getTotalStars,
  getTotalXp,
  loadProgress,
  parseImportedProgressJson,
  recordStageClear,
  saveProgress,
  type AchievementStatus,
  type PlayerProgress,
} from './game/progression.ts';
import { ROLE_META, type PlayerRole } from './game/roles.ts';
import {
  createSandboxPresetState,
  getSandboxPresetMeta,
  getSandboxQuickChips,
  SANDBOX_STORAGE_KEY,
  simulateIncomingPr,
  simulateTeammateMainUpdate,
  type SandboxPresetId,
} from './game/sandbox.ts';
import { getStageTutorialSteps, type SpotlightStep } from './game/stageGuides.ts';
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
  closeIssue,
  closePullRequest,
  commentOnIssue,
  createIssue,
  createPullRequest,
  deleteWorkingFile,
  executeCommand,
  getCurrentBranch,
  loadRepoStateFromStorage,
  mergePullRequest,
  reopenIssue,
  reopenPullRequest,
  saveRepoStateToStorage,
  toggleIssueAssignee,
  toggleIssueLabel,
  writeWorkingFile,
  type GitRepoState,
  type IssueLabel,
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

interface SandboxSession {
  repoState: GitRepoState;
  role: PlayerRole;
  presetId: SandboxPresetId;
  simPushStep: number;
  simPrStep: number;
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

/** サンドボックス起動時の初期ターミナルメッセージを構築する */
function buildSandboxWelcomeEntries(presetId: SandboxPresetId = 'standard'): TerminalEntry[] {
  const meta = getSandboxPresetMeta(presetId);
  return [
    {
      id: `welcome-sandbox-${presetId}`,
      lines: [
        {
          text: `=== SANDBOX: ${meta.label} ===`,
          tone: 'info',
        },
        {
          text: meta.welcomeHint,
          tone: 'muted',
        },
      ],
    },
  ];
}

/**
 * GitRole Quest メインアプリケーション。
 * 全11ワールド（44ステージ）・5種フリー演習サンドボックス・GitHub風ワークスペース（Code / Issues / Pull requests / Commits）・
 * ステージ解説モーダル・スポットライト操作案内・Loading画面遷移＆開発Tips・24実績・検索対応コマンド図鑑を統合する。
 */
export default function App() {
  const [progress, setProgress] = useState<PlayerProgress>(() => loadProgress());
  const [session, setSession] = useState<ActiveStageSession | null>(null);
  const [sandbox, setSandbox] = useState<SandboxSession | null>(null);
  const [activeTab, setActiveTab] = useState<RepoMainTab>('code');
  const [mobilePane, setMobilePane] = useState<'github' | 'terminal'>('github');
  const [selectedPrNumber, setSelectedPrNumber] = useState<number | null>(null);
  const [selectedIssueNumber, setSelectedIssueNumber] = useState<number | null>(null);
  const [terminalEntries, setTerminalEntries] = useState<TerminalEntry[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isBotBusy, setIsBotBusy] = useState(false);
  const [clearModal, setClearModal] = useState<ClearModalInfo | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [briefingOpen, setBriefingOpen] = useState(false);
  const [tutorialActive, setTutorialActive] = useState(false);
  const [transitionState, setTransitionState] = useState<{ label: string; tip: DevTip } | null>(
    null,
  );

  const botTimerRef = useRef<number | null>(null);
  const transitionTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);
  const progressRef = useRef<PlayerProgress>(progress);
  const sessionRef = useRef<ActiveStageSession | null>(session);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    sessionRef.current = session;
  }, [session]);

  // グローバルキーボードショートカット（? キーでコマンド図鑑を開閉）
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setGuideOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  const cancelPendingBot = useCallback(() => {
    if (botTimerRef.current !== null) {
      window.clearTimeout(botTimerRef.current);
      botTimerRef.current = null;
    }
    setIsBotBusy(false);
  }, []);

  const dismissTransition = useCallback(() => {
    if (transitionTimerRef.current !== null) {
      window.clearTimeout(transitionTimerRef.current);
      transitionTimerRef.current = null;
    }
    setTransitionState(null);
  }, []);

  /** 画面遷移オーバーレイ（Loading... + 開発Tips）を軽量表示しつつ即座に切り替える */
  const triggerTransition = useCallback(
    (label: string, preferredWorldId: number | undefined, onSwitch: () => void) => {
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
      onSwitch();
      setTransitionState({
        label,
        tip: pickTransitionTip(preferredWorldId),
      });
      transitionTimerRef.current = window.setTimeout(() => {
        transitionTimerRef.current = null;
        setTransitionState(null);
      }, 1150);
    },
    [],
  );

  useEffect(
    () => () => {
      cancelPendingBot();
      if (transitionTimerRef.current !== null) {
        window.clearTimeout(transitionTimerRef.current);
        transitionTimerRef.current = null;
      }
    },
    [cancelPendingBot],
  );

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

  /** サンドボックスのリポジトリ状態を更新＆永続化する */
  const updateSandboxRepo = useCallback((nextRepo: GitRepoState) => {
    saveRepoStateToStorage(SANDBOX_STORAGE_KEY, nextRepo);
    setSandbox((prev) => (prev ? { ...prev, repoState: nextRepo } : prev));
  }, []);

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
        if (botResult.focusIssueNumber !== undefined) {
          setSelectedIssueNumber(botResult.focusIssueNumber);
        }
      }, 550);
    },
    [cancelPendingBot, commitSessionUpdate, pushToasts, appendTerminalEntry],
  );

  /** ステージ開始（進行中データがあれば復元、すでにクリア済みなら新品から再挑戦） */
  const openStage = useCallback(
    (stageId: string, forceFresh = false, skipTransition = false) => {
      const stage = getStageById(stageId);
      if (!stage) return;

      const runOpen = () => {
        cancelPendingBot();
        setClearModal(null);
        setSandbox(null);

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
        setMobilePane('github');
        setSelectedPrNumber(null);
        setSelectedIssueNumber(null);
        setTutorialActive(false);
        setBriefingOpen(commandsCount === 0);
        setTerminalEntries(buildStageWelcomeEntries(stage));
        window.scrollTo({ top: 0, behavior: 'instant' });
      };

      if (skipTransition) {
        runOpen();
      } else {
        triggerTransition(
          `STAGE ${stage.code}: ${stage.title} を準備中`,
          stage.worldId,
          runOpen,
        );
      }
    },
    [cancelPendingBot, triggerTransition],
  );

  /** フリー演習サンドボックスを開始する */
  const openSandbox = useCallback(
    (forceFresh = false, presetId?: SandboxPresetId, skipTransition = false) => {
      const savedRepo = forceFresh ? null : loadRepoStateFromStorage(SANDBOX_STORAGE_KEY);
      const resolvedPreset: SandboxPresetId =
        presetId ??
        (savedRepo?.repoName === 'sandbox-conflict'
          ? 'conflict'
          : savedRepo?.repoName === 'sandbox-bisect'
            ? 'bisect'
            : savedRepo?.repoName === 'sandbox-rebase'
              ? 'rebase'
              : savedRepo?.repoName === 'sandbox-incident'
                ? 'incident'
                : 'standard');

      const runOpen = () => {
        cancelPendingBot();
        setClearModal(null);
        sessionRef.current = null;
        setSession(null);

        const repoState = savedRepo ?? createSandboxPresetState(resolvedPreset);
        saveRepoStateToStorage(SANDBOX_STORAGE_KEY, repoState);

        setSandbox({
          repoState,
          role: 'collaborator',
          presetId: resolvedPreset,
          simPushStep: 0,
          simPrStep: 0,
        });
        setActiveTab('code');
        setMobilePane('github');
        setSelectedPrNumber(null);
        setSelectedIssueNumber(null);
        setBriefingOpen(false);
        setTutorialActive(false);
        setTerminalEntries(buildSandboxWelcomeEntries(resolvedPreset));
        window.scrollTo({ top: 0, behavior: 'instant' });
      };

      if (skipTransition) {
        runOpen();
      } else {
        triggerTransition(
          `サンドボックス（${getSandboxPresetMeta(resolvedPreset).label}）を準備中`,
          undefined,
          runOpen,
        );
      }
    },
    [cancelPendingBot, triggerTransition],
  );

  const returnToMap = useCallback(() => {
    const runReturn = () => {
      cancelPendingBot();
      setClearModal(null);
      setBriefingOpen(false);
      setTutorialActive(false);
      setSelectedPrNumber(null);
      setSelectedIssueNumber(null);
      setMobilePane('github');
      sessionRef.current = null;
      setSession(null);
      setSandbox(null);
    };

    if (!sessionRef.current && !sandbox) {
      runReturn();
      return;
    }
    triggerTransition('キャンペーンマップへ戻っています', undefined, runReturn);
  }, [cancelPendingBot, sandbox, triggerTransition]);

  const activeStage = useMemo(
    () => (session ? getStageById(session.stageId) ?? null : null),
    [session],
  );

  const tutorialSteps = useMemo(
    () => (activeStage ? getStageTutorialSteps(activeStage) : []),
    [activeStage],
  );

  const handleSpotlightStepActivate = useCallback((step: SpotlightStep) => {
    if (step.tab) {
      setActiveTab(step.tab);
    }
    if (step.mobilePane) {
      setMobilePane(step.mobilePane);
    }
  }, []);

  const activeEvaluation = useMemo(() => {
    if (!session || !activeStage) return null;
    return activeStage.evaluate(session.repoState, session.runtime);
  }, [session, activeStage]);

  const quickChips = useMemo(() => {
    if (session && activeStage) {
      return activeStage.getQuickChips(session.repoState, session.runtime);
    }
    if (sandbox) {
      return getSandboxQuickChips(sandbox.repoState);
    }
    return [];
  }, [session, activeStage, sandbox]);

  /* ------------------------------------------------------------------------
   * ワークスペース操作ハンドラ（ステージ・サンドボックス共通対応）
   * ------------------------------------------------------------------------ */

  const handleExecuteCommand = useCallback(
    (command: string) => {
      const currentRepo = session?.repoState ?? sandbox?.repoState;
      if (!currentRepo) return;

      const currentBranch = getCurrentBranch(currentRepo) ?? 'detached';
      const prompt = `you@gitrole:~/${currentRepo.repoName} (${currentBranch})$`;
      const result = executeCommand(currentRepo, command);

      if (result.clearTerminal) {
        setTerminalEntries([]);
        return;
      }

      appendTerminalEntry({ prompt, command, lines: result.lines });

      if (sandbox) {
        updateSandboxRepo(result.state);
        return;
      }

      if (!session || !activeStage) return;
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
    [
      session,
      sandbox,
      activeStage,
      appendTerminalEntry,
      updateSandboxRepo,
      commitSessionUpdate,
      scheduleBotEvent,
    ],
  );

  const handleSaveFile = useCallback(
    (filePath: string, content: string) => {
      if (sandbox) {
        const nextRepo = writeWorkingFile(sandbox.repoState, filePath, content);
        updateSandboxRepo(nextRepo);
        appendTerminalEntry({
          lines: [{ text: `ファイルを保存しました: ${filePath}`, tone: 'muted' }],
        });
        return;
      }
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
    [sandbox, session, activeStage, updateSandboxRepo, commitSessionUpdate, appendTerminalEntry],
  );

  const handleDeleteFile = useCallback(
    (filePath: string) => {
      if (sandbox) {
        const nextRepo = deleteWorkingFile(sandbox.repoState, filePath);
        updateSandboxRepo(nextRepo);
        appendTerminalEntry({
          lines: [{ text: `ファイルを削除しました: ${filePath}`, tone: 'warning' }],
        });
        return;
      }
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
    [sandbox, session, activeStage, updateSandboxRepo, commitSessionUpdate, appendTerminalEntry],
  );

  const handleSwitchBranch = useCallback(
    (branchName: string) => {
      handleExecuteCommand(`git switch ${branchName}`);
    },
    [handleExecuteCommand],
  );

  const handleCreatePr = useCallback(
    (params: { title: string; description: string; baseBranch: string; headBranch: string }) => {
      if (sandbox) {
        const res = createPullRequest(sandbox.repoState, { ...params, author: 'you' });
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [
            {
              text: `Pull Request #${res.pr.number} を作成しました: ${res.pr.title} (${res.pr.baseBranch} ← ${res.pr.headBranch})`,
              tone: 'info',
            },
          ],
        });
        return { ok: true, prNumber: res.pr.number };
      }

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
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      scheduleBotEvent,
    ],
  );

  const handleMergePr = useCallback(
    (prNumber: number, strategy: MergeStrategy = 'merge') => {
      if (sandbox) {
        const roleLabel = ROLE_META[sandbox.role].shortLabel;
        const res = mergePullRequest(sandbox.repoState, prNumber, 'you', roleLabel, strategy);
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [
            {
              text: `Pull Request #${prNumber} を ${res.pr.baseBranch} へ${strategy === 'squash' ? 'Squash ' : ''}マージしました！`,
              tone: 'success',
            },
          ],
        });
        return { ok: true };
      }

      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };

      if (activeStage.beforeMergeGuard) {
        const guard = activeStage.beforeMergeGuard(session.repoState, prNumber, strategy);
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
      const res = mergePullRequest(session.repoState, prNumber, 'you', roleLabel, strategy);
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
            text: `Pull Request #${prNumber} を ${res.pr.baseBranch} へ${strategy === 'squash' ? 'Squash ' : ''}マージしました！`,
            tone: 'success',
          },
        ],
      });

      return { ok: true };
    },
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      pushToasts,
    ],
  );

  const handleClosePr = useCallback(
    (prNumber: number) => {
      if (sandbox) {
        const roleLabel = ROLE_META[sandbox.role].shortLabel;
        const res = closePullRequest(
          sandbox.repoState,
          prNumber,
          'you',
          roleLabel,
          'サンドボックス上でこの Pull Request をクローズしました。',
        );
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [{ text: `Pull Request #${prNumber} をクローズしました。`, tone: 'warning' }],
        });
        return { ok: true };
      }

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
    [sandbox, session, activeStage, updateSandboxRepo, commitSessionUpdate, appendTerminalEntry],
  );

  const handleReopenPr = useCallback(
    (prNumber: number) => {
      if (sandbox) {
        const roleLabel = ROLE_META[sandbox.role].shortLabel;
        const res = reopenPullRequest(sandbox.repoState, prNumber, 'you', roleLabel);
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        return { ok: true };
      }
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
    [sandbox, session, activeStage, updateSandboxRepo, commitSessionUpdate],
  );

  const handleRequestChanges = useCallback(
    (prNumber: number, comment: string) => {
      if (sandbox) {
        const res = addPullRequestReview(sandbox.repoState, prNumber, {
          author: 'you',
          authorRole: ROLE_META[sandbox.role].shortLabel,
          reviewState: 'changes_requested',
          body: comment,
        });
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [{ text: `PR #${prNumber} へ Request changes を送信しました。`, tone: 'warning' }],
        });
        return { ok: true };
      }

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
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      scheduleBotEvent,
    ],
  );

  const handleCommentPr = useCallback(
    (prNumber: number, comment: string) => {
      if (sandbox) {
        const res = addPullRequestReview(sandbox.repoState, prNumber, {
          author: 'you',
          authorRole: ROLE_META[sandbox.role].shortLabel,
          body: comment,
        });
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        return { ok: true };
      }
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
    [sandbox, session, activeStage, updateSandboxRepo, commitSessionUpdate],
  );

  /* ------------------------------------------------------------------------
   * Issue 操作ハンドラ（ステージ・サンドボックス共通対応）
   * ------------------------------------------------------------------------ */

  const handleCreateIssue = useCallback(
    (params: { title: string; body: string; labels: IssueLabel[] }) => {
      if (sandbox) {
        const res = createIssue(sandbox.repoState, {
          ...params,
          author: 'you',
          authorRole: ROLE_META[sandbox.role].shortLabel,
        });
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [
            {
              text: `Issue #${res.issue.number} を作成しました: ${res.issue.title}`,
              tone: 'info',
            },
          ],
        });
        return { ok: true, issueNumber: res.issue.number };
      }

      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = createIssue(session.repoState, {
        ...params,
        author: 'you',
        authorRole: ROLE_META[activeStage.role].shortLabel,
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
        lines: [
          {
            text: `Issue #${res.issue.number} を作成しました: ${res.issue.title}`,
            tone: 'info',
          },
        ],
      });

      if (activeStage.onIssueCreated) {
        const botRes = activeStage.onIssueCreated(res.state, session.runtime, res.issue.number);
        scheduleBotEvent(activeStage, botRes);
      }

      return { ok: true, issueNumber: res.issue.number };
    },
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      scheduleBotEvent,
    ],
  );

  const handleCommentIssue = useCallback(
    (issueNumber: number, body: string) => {
      if (sandbox) {
        const res = commentOnIssue(sandbox.repoState, issueNumber, {
          author: 'you',
          authorRole: ROLE_META[sandbox.role].shortLabel,
          body,
        });
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [{ text: `Issue #${issueNumber} にコメントを投稿しました。`, tone: 'muted' }],
        });
        return { ok: true };
      }

      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = commentOnIssue(session.repoState, issueNumber, {
        author: 'you',
        authorRole: ROLE_META[activeStage.role].shortLabel,
        body,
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
        lines: [{ text: `Issue #${issueNumber} にコメントを投稿しました。`, tone: 'muted' }],
      });
      if (activeStage.onIssueUpdated) {
        const botRes = activeStage.onIssueUpdated(res.state, session.runtime, issueNumber);
        scheduleBotEvent(activeStage, botRes);
      }
      return { ok: true };
    },
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      scheduleBotEvent,
    ],
  );

  const handleToggleIssueLabel = useCallback(
    (issueNumber: number, label: IssueLabel) => {
      if (sandbox) {
        const res = toggleIssueLabel(sandbox.repoState, issueNumber, label, 'you');
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [{ text: `Issue #${issueNumber} のラベル「${label}」を更新しました。`, tone: 'muted' }],
        });
        return { ok: true };
      }

      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = toggleIssueLabel(session.repoState, issueNumber, label, 'you');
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
        lines: [{ text: `Issue #${issueNumber} のラベル「${label}」を更新しました。`, tone: 'muted' }],
      });
      if (activeStage.onIssueUpdated) {
        const botRes = activeStage.onIssueUpdated(res.state, session.runtime, issueNumber);
        scheduleBotEvent(activeStage, botRes);
      }
      return { ok: true };
    },
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      scheduleBotEvent,
    ],
  );

  const handleToggleIssueAssignee = useCallback(
    (issueNumber: number, assignee = 'you') => {
      if (sandbox) {
        const res = toggleIssueAssignee(sandbox.repoState, issueNumber, assignee, 'you');
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [{ text: `Issue #${issueNumber} の担当者（${assignee}）を更新しました。`, tone: 'muted' }],
        });
        return { ok: true };
      }

      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = toggleIssueAssignee(session.repoState, issueNumber, assignee, 'you');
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
        lines: [{ text: `Issue #${issueNumber} の担当者（${assignee}）を更新しました。`, tone: 'muted' }],
      });
      if (activeStage.onIssueUpdated) {
        const botRes = activeStage.onIssueUpdated(res.state, session.runtime, issueNumber);
        scheduleBotEvent(activeStage, botRes);
      }
      return { ok: true };
    },
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      scheduleBotEvent,
    ],
  );

  const handleCloseIssue = useCallback(
    (issueNumber: number) => {
      if (sandbox) {
        const res = closeIssue(
          sandbox.repoState,
          issueNumber,
          'you',
          ROLE_META[sandbox.role].shortLabel,
        );
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [{ text: `Issue #${issueNumber} をクローズしました。`, tone: 'warning' }],
        });
        return { ok: true };
      }

      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = closeIssue(
        session.repoState,
        issueNumber,
        'you',
        ROLE_META[activeStage.role].shortLabel,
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
        lines: [{ text: `Issue #${issueNumber} をクローズしました。`, tone: 'warning' }],
      });
      if (activeStage.onIssueUpdated) {
        const botRes = activeStage.onIssueUpdated(res.state, session.runtime, issueNumber);
        scheduleBotEvent(activeStage, botRes);
      }
      return { ok: true };
    },
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      scheduleBotEvent,
    ],
  );

  const handleReopenIssue = useCallback(
    (issueNumber: number) => {
      if (sandbox) {
        const res = reopenIssue(
          sandbox.repoState,
          issueNumber,
          'you',
          ROLE_META[sandbox.role].shortLabel,
        );
        if (!res.ok) return { ok: false, error: res.error };
        updateSandboxRepo(res.state);
        appendTerminalEntry({
          lines: [{ text: `Issue #${issueNumber} を再オープンしました。`, tone: 'info' }],
        });
        return { ok: true };
      }

      if (!session || !activeStage) return { ok: false, error: 'ステージが選択されていません。' };
      const res = reopenIssue(
        session.repoState,
        issueNumber,
        'you',
        ROLE_META[activeStage.role].shortLabel,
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
        lines: [{ text: `Issue #${issueNumber} を再オープンしました。`, tone: 'info' }],
      });
      if (activeStage.onIssueUpdated) {
        const botRes = activeStage.onIssueUpdated(res.state, session.runtime, issueNumber);
        scheduleBotEvent(activeStage, botRes);
      }
      return { ok: true };
    },
    [
      sandbox,
      session,
      activeStage,
      updateSandboxRepo,
      commitSessionUpdate,
      appendTerminalEntry,
      scheduleBotEvent,
    ],
  );

  /* ------------------------------------------------------------------------
   * サンドボックス固有シミュレータ操作
   * ------------------------------------------------------------------------ */

  const handleSandboxRoleChange = useCallback(
    (nextRole: PlayerRole) => {
      setSandbox((prev) => (prev ? { ...prev, role: nextRole } : prev));
      pushToasts([
        {
          title: `役割を「${ROLE_META[nextRole].label}」へ切り替えました`,
          body: ROLE_META[nextRole].description,
          tone: 'info',
        },
      ]);
    },
    [pushToasts],
  );

  const handleSandboxSimulatePush = useCallback(() => {
    if (!sandbox) return;
    const { state: nextRepo, summary } = simulateTeammateMainUpdate(
      sandbox.repoState,
      sandbox.simPushStep,
    );
    saveRepoStateToStorage(SANDBOX_STORAGE_KEY, nextRepo);
    setSandbox((prev) =>
      prev ? { ...prev, repoState: nextRepo, simPushStep: prev.simPushStep + 1 } : prev,
    );
    appendTerminalEntry({
      lines: [
        { text: `[Sandbox Bot] ${summary}`, tone: 'warning' },
        {
          text: 'ヒント: "git fetch" や "git pull origin main" / "git rebase origin/main" を試してみましょう。',
          tone: 'muted',
        },
      ],
    });
    pushToasts([
      {
        title: 'チームメンバーが origin/main を更新',
        body: `${summary} \`git pull origin main\` や \`git fetch\` で挙動を確認できます。`,
        tone: 'warning',
      },
    ]);
  }, [sandbox, appendTerminalEntry, pushToasts]);

  const handleSandboxSimulatePr = useCallback(() => {
    if (!sandbox) return;
    const result = simulateIncomingPr(sandbox.repoState, sandbox.simPrStep);
    saveRepoStateToStorage(SANDBOX_STORAGE_KEY, result.state);
    setSandbox((prev) =>
      prev ? { ...prev, repoState: result.state, simPrStep: prev.simPrStep + 1 } : prev,
    );
    appendTerminalEntry({
      lines: [{ text: `[Sandbox Bot] ${result.summary}`, tone: 'info' }],
    });
    pushToasts([
      {
        title: `レビュー用 PR #${result.prNumber} が届きました`,
        body: `${result.summary} Pull requests タブの Files changed をチェックしましょう。`,
        tone: result.kind === 'safe' ? 'info' : 'warning',
      },
    ]);
    if (result.prNumber > 0) {
      setActiveTab('pulls');
      setSelectedPrNumber(result.prNumber);
    }
  }, [sandbox, appendTerminalEntry, pushToasts]);

  const handleSandboxSelectPreset = useCallback(
    (presetId: SandboxPresetId) => {
      clearRepoStateFromStorage(SANDBOX_STORAGE_KEY);
      openSandbox(true, presetId, true);
      const meta = getSandboxPresetMeta(presetId);
      pushToasts([
        {
          title: `プリセット「${meta.label}」を読み込みました`,
          body: meta.description,
          tone: 'info',
        },
      ]);
    },
    [openSandbox, pushToasts],
  );

  const handleResetSandbox = useCallback(() => {
    const activePreset = sandbox?.presetId ?? 'standard';
    clearRepoStateFromStorage(SANDBOX_STORAGE_KEY);
    openSandbox(true, activePreset, true);
    pushToasts([
      {
        title: 'サンドボックスを初期化しました',
        body: `「${getSandboxPresetMeta(activePreset).label}」を初期状態に戻しました。`,
        tone: 'info',
      },
    ]);
  }, [sandbox?.presetId, openSandbox, pushToasts]);

  /* ------------------------------------------------------------------------
   * ステージ進捗・ヒント・リセット・バックアップ復元
   * ------------------------------------------------------------------------ */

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
    openStage(activeStage.id, true, true);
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

  const handleImportProgress = useCallback(
    (rawJson: string) => {
      const parsed = parseImportedProgressJson(rawJson);
      if (!parsed.ok) {
        pushToasts([
          {
            title: 'バックアップの復元に失敗しました',
            body: parsed.error,
            tone: 'danger',
          },
        ]);
        return;
      }
      progressRef.current = parsed.progress;
      saveProgress(parsed.progress);
      setProgress(parsed.progress);
      const count = Object.keys(parsed.progress.clearedStages).length;
      pushToasts([
        {
          title: '進捗バックアップを復元しました',
          body: `${count} ステージのクリア記録・XP・★評価を読み込みました。`,
          tone: 'success',
        },
      ]);
    },
    [pushToasts],
  );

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

  const isInWorkspace = Boolean((session && activeStage && activeEvaluation) || sandbox);

  return (
    <div className="min-h-screen bg-[#0d1117] text-[#e6edf3]">
      {/* グローバル上部ヘッダー（GitHub Dark準拠 #010409） */}
      <header className="sticky top-0 z-30 border-b border-[#30363d] bg-[#010409]/95 backdrop-blur">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2.5 px-4 py-2.5">
          <div className="flex items-center gap-2.5">
            {isInWorkspace && (
              <button
                id="back-to-map-btn"
                type="button"
                onClick={returnToMap}
                className="inline-flex items-center gap-1.5 rounded-md border border-[#30363d] bg-[#161b22] px-2.5 py-1 text-xs font-medium text-[#c9d1d9] hover:border-[#58a6ff] hover:text-[#e6edf3] transition-colors"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>マップへ戻る</span>
              </button>
            )}

            <button
              type="button"
              onClick={returnToMap}
              className="flex items-center gap-2 text-left"
            >
              <GitBranch className="h-5 w-5 text-[#58a6ff]" />
              <span className="text-sm sm:text-base font-bold tracking-tight text-[#e6edf3]">
                GitRole Quest
              </span>
            </button>
          </div>

          {/* サンドボックス・コマンド図鑑 & プレイヤーランク常時ステータス */}
          <div className="flex items-center gap-2 text-xs">
            {!sandbox && (
              <button
                id="header-sandbox-btn"
                type="button"
                onClick={() => openSandbox()}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#30363d] bg-[#161b22] px-2.5 py-1 text-[#56d364] hover:border-[#3fb950] transition-colors"
              >
                <FlaskConical className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">サンドボックス</span>
              </button>
            )}
            <button
              id="header-command-guide-btn"
              type="button"
              onClick={() => setGuideOpen(true)}
              title="Git コマンド図鑑を開く（キーボードショートカット: ?）"
              className="inline-flex items-center gap-1.5 rounded-full border border-[#30363d] bg-[#161b22] px-2.5 py-1 text-[#79c0ff] hover:border-[#58a6ff] transition-colors"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">コマンド図鑑</span>
              <kbd className="hidden md:inline-block rounded border border-[#30363d] bg-[#0d1117] px-1 text-[10px] font-mono text-[#8b949e]">
                ?
              </kbd>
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

      {/* メイン領域: キャンペーンマップ / ステージワークスペース / サンドボックス */}
      {!isInWorkspace ? (
        <main>
          <CampaignMap
            progress={progress}
            onSelectStage={(id) => openStage(id)}
            onOpenSandbox={() => openSandbox()}
            onToggleUnlockAll={handleToggleUnlockAll}
            onResetAllProgress={handleResetAllProgress}
            onImportProgress={handleImportProgress}
            onOpenCommandGuide={() => setGuideOpen(true)}
          />
        </main>
      ) : sandbox ? (
        <main className="mx-auto max-w-[1440px] p-3 sm:p-4">
          <RepositoryWorkspace
            repoState={sandbox.repoState}
            role={sandbox.role}
            activeTab={activeTab}
            onChangeTab={setActiveTab}
            mobilePane={mobilePane}
            onChangeMobilePane={setMobilePane}
            selectedPrNumber={selectedPrNumber}
            onSelectPr={setSelectedPrNumber}
            selectedIssueNumber={selectedIssueNumber}
            onSelectIssue={setSelectedIssueNumber}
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
            onCreateIssue={handleCreateIssue}
            onCommentIssue={handleCommentIssue}
            onToggleIssueLabel={handleToggleIssueLabel}
            onToggleIssueAssignee={handleToggleIssueAssignee}
            onCloseIssue={handleCloseIssue}
            onReopenIssue={handleReopenIssue}
            missionBanner={
              <SandboxBanner
                role={sandbox.role}
                presetId={sandbox.presetId}
                onSelectPreset={handleSandboxSelectPreset}
                onChangeRole={handleSandboxRoleChange}
                onSimulateTeammatePush={handleSandboxSimulatePush}
                onSimulateIncomingPr={handleSandboxSimulatePr}
                onResetSandbox={handleResetSandbox}
              />
            }
          />
        </main>
      ) : (
        session &&
        activeStage &&
        activeEvaluation && (
          <main className="mx-auto max-w-[1440px] p-3 sm:p-4">
            <RepositoryWorkspace
              repoState={session.repoState}
              role={activeStage.role}
              activeTab={activeTab}
              onChangeTab={setActiveTab}
              mobilePane={mobilePane}
              onChangeMobilePane={setMobilePane}
              selectedPrNumber={selectedPrNumber}
              onSelectPr={setSelectedPrNumber}
              selectedIssueNumber={selectedIssueNumber}
              onSelectIssue={setSelectedIssueNumber}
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
              onCreateIssue={handleCreateIssue}
              onCommentIssue={handleCommentIssue}
              onToggleIssueLabel={handleToggleIssueLabel}
              onToggleIssueAssignee={handleToggleIssueAssignee}
              onCloseIssue={handleCloseIssue}
              onReopenIssue={handleReopenIssue}
              missionBanner={
                <MissionPanel
                  stage={activeStage}
                  evaluation={activeEvaluation}
                  revealedHints={session.revealedHints}
                  hintsUsed={session.hintsUsed}
                  commandsCount={session.commandsCount}
                  isBotBusy={isBotBusy}
                  onRevealNextHint={handleRevealNextHint}
                  onOpenBriefing={() => {
                    setTutorialActive(false);
                    setBriefingOpen(true);
                  }}
                  onStartTutorial={() => {
                    setBriefingOpen(false);
                    setTutorialActive(true);
                  }}
                  onResetStage={handleResetStage}
                />
              }
            />
          </main>
        )
      )}

      {/* ステージ解説モーダル（初回開始時および再表示ボタンで表示） */}
      {!transitionState && briefingOpen && activeStage && (
        <StageBriefingModal
          stage={activeStage}
          onStartWithTutorial={() => {
            setBriefingOpen(false);
            setTutorialActive(true);
          }}
          onStartDirect={() => setBriefingOpen(false)}
        />
      )}

      {/* スポットライト操作案内（対象ボタン以外を暗転してステップ誘導） */}
      {!transitionState &&
        !briefingOpen &&
        tutorialActive &&
        activeStage &&
        tutorialSteps.length > 0 && (
          <SpotlightTutorial
            steps={tutorialSteps}
            onStepActivate={handleSpotlightStepActivate}
            onFinish={() => setTutorialActive(false)}
          />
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
          onBackToMap={returnToMap}
          onClose={() => setClearModal(null)}
        />
      )}

      {/* Gitコマンド図鑑モーダル */}
      {guideOpen && <CommandGuideModal onClose={() => setGuideOpen(false)} />}

      {/* 画面遷移ローディング & 開発Tipsオーバーレイ */}
      {transitionState && (
        <ScreenTransitionOverlay
          label={transitionState.label}
          tip={transitionState.tip}
          onSkip={dismissTransition}
        />
      )}

      {/* Botイベント通知トースト */}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
