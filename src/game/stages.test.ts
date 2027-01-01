import { describe, expect, it } from 'vitest';
import {
  addPullRequestReview,
  createPullRequest,
  executeCommand,
  mergePullRequest,
  writeWorkingFile,
} from '../git/index.ts';
import {
  calculateStars,
  createEmptyProgress,
  getRankInfo,
  isStageUnlocked,
  recordStageClear,
} from './progression.ts';
import { getRolePermissions } from './roles.ts';
import { getStageById, STAGE_IDS_IN_ORDER, type StageRuntimeFlags } from './stages.ts';

describe('ランク・★評価・役割権限制御', () => {
  it('ヒント未使用で★★★、1回で★★☆、2回以上で★☆☆になる', () => {
    expect(calculateStars(0)).toBe(3);
    expect(calculateStars(1)).toBe(2);
    expect(calculateStars(2)).toBe(1);
    expect(calculateStars(5)).toBe(1);
  });

  it('獲得XPに応じてLv.1〜Lv.6のランクへ正しく昇格する', () => {
    expect(getRankInfo(0).level).toBe(1);
    expect(getRankInfo(100).level).toBe(2);
    expect(getRankInfo(250).level).toBe(3);
    expect(getRankInfo(450).level).toBe(4);
    expect(getRankInfo(700).level).toBe(5);
    expect(getRankInfo(1000).level).toBe(6);
  });

  it('1ステージずつクリアで解放され、unlockAllトグルONで全ステージ解放される', () => {
    let progress = createEmptyProgress();
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, 'stage-1', progress)).toBe(true);
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, 'stage-2', progress)).toBe(false);

    progress = recordStageClear(progress, 'stage-1', 100, 0).next;
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, 'stage-2', progress)).toBe(true);
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, 'stage-3', progress)).toBe(false);

    const unlockedProgress = { ...progress, unlockAll: true };
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, 'stage-5', unlockedProgress)).toBe(true);
  });

  it('開発者ロールはマージ不可、管理者ロールはレビューおよびマージ可能である', () => {
    expect(getRolePermissions('developer').canMergePullRequest).toBe(false);
    expect(getRolePermissions('maintainer').canMergePullRequest).toBe(true);
    expect(getRolePermissions('maintainer').canReviewPullRequest).toBe(true);
  });
});

describe('全5ステージ自動クリア判定とBotイベント', () => {
  it('Stage 1（個人）: ファイル編集 → add → commit でクリア判定になる', () => {
    const stage = getStageById('stage-1')!;
    let state = stage.createInitialState();
    const runtime: StageRuntimeFlags = {};

    expect(stage.evaluate(state, runtime).isCleared).toBe(false);

    state = writeWorkingFile(state, 'README.md', '# Hello GitRole Quest\n最初のコミット！\n');
    state = executeCommand(state, 'git add README.md').state;
    expect(stage.evaluate(state, runtime).isCleared).toBe(false);

    state = executeCommand(state, 'git commit -m "docs: 自己紹介を追記"').state;
    expect(stage.evaluate(state, runtime).isCleared).toBe(true);
  });

  it('Stage 2（個人）: switch -c → コミット → switch main → merge でクリア判定になる', () => {
    const stage = getStageById('stage-2')!;
    let state = stage.createInitialState();
    const runtime: StageRuntimeFlags = {};

    state = executeCommand(state, 'git switch -c feature/greeting').state;
    state = writeWorkingFile(
      state,
      'app.ts',
      'export const APP_NAME = "Feature Lab";\nexport function getGreeting(): string { return "こんにちは！"; }\n',
    );
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "feat: 挨拶を更新"').state;
    expect(stage.evaluate(state, runtime).isCleared).toBe(false);

    state = executeCommand(state, 'git switch main').state;
    state = executeCommand(state, 'git merge feature/greeting').state;
    expect(stage.evaluate(state, runtime).isCleared).toBe(true);
  });

  it('Stage 3（開発者ロール）: Push → PR作成 → Bot差し戻し → v1追加＆再Push → 自動マージでクリア', () => {
    const stage = getStageById('stage-3')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};

    state = executeCommand(state, 'git switch -c feature/api-path').state;
    state = writeWorkingFile(
      state,
      'api.ts',
      'export const API_ENDPOINT = "/api/users";\nexport function fetchUsersUrl(): string { return API_ENDPOINT; }\n',
    );
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "feat: APIパスを変更"').state;
    state = executeCommand(state, 'git push -u origin feature/api-path').state;

    const prRes = createPullRequest(state, {
      title: 'feat: APIパスを更新',
      description: '/api/users へ変更しました',
      baseBranch: 'main',
      headBranch: 'feature/api-path',
      author: 'you',
    });
    expect(prRes.ok).toBe(true);
    if (!prRes.ok) return;
    state = prRes.state;

    // 管理者Botが「v1を追加して」と差し戻す
    const botReject = stage.onPrCreated!(state, runtime, prRes.pr.number);
    expect(botReject).not.toBeNull();
    state = botReject!.state;
    runtime = botReject!.runtime;
    expect(state.remote.pullRequests[0].reviewState).toBe('changes_requested');
    expect(stage.evaluate(state, runtime).isCleared).toBe(false);

    // v1 を追記して追加コミット＆再Push
    state = writeWorkingFile(
      state,
      'api.ts',
      'export const API_ENDPOINT = "/api/v1/users";\nexport function fetchUsersUrl(): string { return API_ENDPOINT; }\n',
    );
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "fix: パスにv1を追加"').state;
    const push2 = executeCommand(state, 'git push');
    state = push2.state;

    // 管理者Botが承認＆自動マージ
    const botMerge = stage.onCommandExecuted!(state, runtime, push2);
    expect(botMerge).not.toBeNull();
    state = botMerge!.state;
    runtime = botMerge!.runtime;

    expect(state.remote.pullRequests[0].status).toBe('merged');
    expect(stage.evaluate(state, runtime).isCleared).toBe(true);
  });

  it('Stage 4（管理者ロール）: CSS修正PRマージ・秘密鍵PRガード＆差し戻し・Bot修正後マージでクリア', () => {
    const stage = getStageById('stage-4')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};

    expect(state.remote.pullRequests).toHaveLength(2);
    const cssPr = state.remote.pullRequests.find((p) => p.headBranch === 'fix/button-style')!;
    const secretPr = state.remote.pullRequests.find((p) => p.headBranch === 'feat/payment-api')!;

    // 秘密鍵が残ったPR #2はマージガードでブロックされる
    expect(stage.beforeMergeGuard!(state, secretPr.number).allowed).toBe(false);

    // 安全なPR #1はマージ成功
    expect(stage.beforeMergeGuard!(state, cssPr.number).allowed).toBe(true);
    const merge1 = mergePullRequest(state, cssPr.number, 'you', '管理者');
    expect(merge1.ok).toBe(true);
    if (!merge1.ok) return;
    state = merge1.state;
    expect(stage.evaluate(state, runtime).isCleared).toBe(false);

    // PR #2に Request changes を送信 → 開発者Botが秘密鍵を削除して再Push
    const revRes = addPullRequestReview(state, secretPr.number, {
      author: 'you',
      authorRole: '管理者',
      reviewState: 'changes_requested',
      body: '秘密鍵の直書きを削除してください',
    });
    expect(revRes.ok).toBe(true);
    if (!revRes.ok) return;
    state = revRes.state;

    const botFix = stage.onPrReviewed!(state, runtime, secretPr.number, 'changes_requested');
    expect(botFix).not.toBeNull();
    state = botFix!.state;
    runtime = botFix!.runtime;

    // 修正後はセキュリティガードを通過して安全にマージ可能
    expect(stage.beforeMergeGuard!(state, secretPr.number).allowed).toBe(true);
    const merge2 = mergePullRequest(state, secretPr.number, 'you', '管理者');
    expect(merge2.ok).toBe(true);
    if (!merge2.ok) return;
    state = merge2.state;

    expect(stage.evaluate(state, runtime).isCleared).toBe(true);
    const finalMainConfig = state.remote.commits[state.remote.branches['main']].tree['config.ts'];
    expect(finalMainConfig).not.toContain('sk_live_');
    expect(finalMainConfig).toContain('VITE_PAYMENT_API_KEY');
  });

  it('Stage 5（共同開発ロール）: Bot先行更新 → pullコンフリクト → 解消＆コミット＆Push → PRマージでクリア', () => {
    const stage = getStageById('stage-5')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};

    state = executeCommand(state, 'git switch -c feature/release-note').state;
    state = writeWorkingFile(
      state,
      'release.ts',
      'export const APP_TITLE = "GitRole Portal";\nexport const VERSION = "2.0.0";\nexport const RELEASE_NOTE = "新機能: リアルタイム履歴グラフを追加";\nexport const TEAM = "core-engineering";\n',
    );
    state = executeCommand(state, 'git add .').state;
    const commit1 = executeCommand(state, 'git commit -m "docs: リリースノートを更新"');
    state = commit1.state;

    // 別メンバーBotが origin/main を先行更新
    const botUpdate = stage.onCommandExecuted!(state, runtime, commit1);
    expect(botUpdate).not.toBeNull();
    state = botUpdate!.state;
    runtime = botUpdate!.runtime;
    expect(runtime.stage5BotPushed).toBe(true);

    // git pull origin main でコンフリクト発生
    const pullRes = executeCommand(state, 'git pull origin main');
    expect(pullRes.exitCode).toBe(1);
    expect(pullRes.meta?.hadConflict).toBe(true);
    state = pullRes.state;

    // コンフリクトを解消して保存 → add → commit → push
    state = writeWorkingFile(
      state,
      'release.ts',
      'export const APP_TITLE = "GitRole Portal";\nexport const VERSION = "2.0.0";\nexport const RELEASE_NOTE = "v2.0.0 新機能と緊急セキュリティ修正を統合";\nexport const TEAM = "core-engineering";\n',
    );
    state = executeCommand(state, 'git add release.ts').state;
    const commit2 = executeCommand(state, 'git commit -m "merge: コンフリクトを解消"');
    expect(commit2.exitCode).toBe(0);
    state = commit2.state;

    const pushRes = executeCommand(state, 'git push -u origin feature/release-note');
    expect(pushRes.exitCode).toBe(0);
    state = pushRes.state;

    const prRes = createPullRequest(state, {
      title: 'docs: リリースノート統合',
      description: 'origin/main とのコンフリクトを解消して統合しました',
      baseBranch: 'main',
      headBranch: 'feature/release-note',
      author: 'you',
    });
    expect(prRes.ok).toBe(true);
    if (!prRes.ok) return;
    state = prRes.state;
    expect(stage.evaluate(state, runtime).isCleared).toBe(false);

    const mergeRes = mergePullRequest(state, prRes.pr.number, 'you', '共同開発');
    expect(mergeRes.ok).toBe(true);
    if (!mergeRes.ok) return;
    state = mergeRes.state;

    expect(stage.evaluate(state, runtime).isCleared).toBe(true);
  });
});
