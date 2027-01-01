import { describe, expect, it } from 'vitest';
import {
  addPullRequestReview,
  closePullRequest,
  createPullRequest,
  executeCommand,
  mergePullRequest,
  writeWorkingFile,
} from '../git/index.ts';
import {
  calculateStars,
  createEmptyProgress,
  getAchievementStatuses,
  getRankInfo,
  isStageUnlocked,
  recordStageClear,
} from './progression.ts';
import { getRolePermissions } from './roles.ts';
import {
  getStageById,
  STAGE_IDS_IN_ORDER,
  STAGES,
  WORLDS,
  type StageRuntimeFlags,
} from './stages.ts';

describe('ワールド構成・ランク・実績・役割権限', () => {
  it('全5ワールド×3サブステージ（1-1〜5-3）の計15ステージが定義されている', () => {
    expect(WORLDS).toHaveLength(5);
    expect(STAGES).toHaveLength(15);
    expect(STAGE_IDS_IN_ORDER[0]).toBe('1-1');
    expect(STAGE_IDS_IN_ORDER[14]).toBe('5-3');
  });

  it('ヒント未使用で★★★、Lv.1〜Lv.10昇格、および実績解除が正しく計算される', () => {
    expect(calculateStars(0)).toBe(3);
    expect(calculateStars(1)).toBe(2);
    expect(calculateStars(2)).toBe(1);

    expect(getRankInfo(0).level).toBe(1);
    expect(getRankInfo(80).level).toBe(2);
    expect(getRankInfo(1100).level).toBe(6);
    expect(getRankInfo(2800).level).toBe(10);

    let progress = createEmptyProgress();
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, '1-1', progress)).toBe(true);
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, '1-2', progress)).toBe(false);

    const clear1 = recordStageClear(progress, '1-1', 80, 0, 2);
    progress = clear1.next;
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, '1-2', progress)).toBe(true);
    expect(clear1.newlyUnlockedAchievements.map((a) => a.id)).toContain('first-commit');
    expect(clear1.newlyUnlockedAchievements.map((a) => a.id)).toContain('perfect-star');

    const unlockedAll = { ...progress, unlockAll: true };
    expect(isStageUnlocked(STAGE_IDS_IN_ORDER, '5-3', unlockedAll)).toBe(true);
    expect(getAchievementStatuses(progress).some((a) => a.unlocked)).toBe(true);
  });

  it('開発者ロールはマージ不可、管理者ロールはレビューおよびマージ可能である', () => {
    expect(getRolePermissions('developer').canMergePullRequest).toBe(false);
    expect(getRolePermissions('maintainer').canMergePullRequest).toBe(true);
    expect(getRolePermissions('maintainer').canReviewPullRequest).toBe(true);
  });
});

describe('World 1（1-1〜1-3）自動クリア判定', () => {
  it('Stage 1-1: ファイル編集 → add → commit でクリア', () => {
    const stage = getStageById('1-1')!;
    let state = stage.createInitialState();
    state = writeWorkingFile(state, 'README.md', '# Hello\n学習目標\n');
    state = executeCommand(state, 'git add README.md').state;
    state = executeCommand(state, 'git commit -m "docs: 学習目標を追記"').state;
    expect(stage.evaluate(state, {}).isCleared).toBe(true);
  });

  it('Stage 1-2: debug.js を git restore で取り消し、price.js のみコミットしてクリア', () => {
    const stage = getStageById('1-2')!;
    let state = stage.createInitialState();
    expect(stage.evaluate(state, {}).isCleared).toBe(false);

    state = executeCommand(state, 'git restore debug.js').state;
    state = executeCommand(state, 'git add price.js').state;
    state = executeCommand(state, 'git commit -m "fix: 税込計算"').state;
    expect(stage.evaluate(state, {}).isCleared).toBe(true);
  });

  it('Stage 1-3: 新規 CHANGELOG.md と README.md を2コミットに分けてクリア', () => {
    const stage = getStageById('1-3')!;
    let state = stage.createInitialState();
    state = writeWorkingFile(state, 'CHANGELOG.md', '# Changelog\n- v1.0.0\n');
    state = executeCommand(state, 'git add CHANGELOG.md').state;
    state = executeCommand(state, 'git commit -m "docs: CHANGELOG追加"').state;
    expect(stage.evaluate(state, {}).isCleared).toBe(false);

    state = writeWorkingFile(state, 'README.md', '# Docs Craft\n詳細を追記しました。\n');
    state = executeCommand(state, 'git add README.md').state;
    state = executeCommand(state, 'git commit -m "docs: README更新"').state;
    expect(stage.evaluate(state, {}).isCleared).toBe(true);
  });
});

describe('World 2（2-1〜2-3）自動クリア判定', () => {
  it('Stage 2-1: switch -c → コミット → main へ Fast-Forward マージでクリア', () => {
    const stage = getStageById('2-1')!;
    let state = stage.createInitialState();
    state = executeCommand(state, 'git switch -c feature/greeting').state;
    state = writeWorkingFile(state, 'app.ts', 'export const APP_NAME = "Lab";\n');
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "feat: 更新"').state;
    state = executeCommand(state, 'git switch main').state;
    state = executeCommand(state, 'git merge feature/greeting').state;
    expect(stage.evaluate(state, {}).isCleared).toBe(true);
  });

  it('Stage 2-2: 枝分かれブランチで追加コミットし 3-way マージしてクリア', () => {
    const stage = getStageById('2-2')!;
    let state = stage.createInitialState();
    state = executeCommand(state, 'git switch feature/footer').state;
    state = writeWorkingFile(state, 'footer.ts', 'export const FOOTER_TEXT = "© 2027 GitRole";\n');
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "feat: コピーライト追記"').state;
    state = executeCommand(state, 'git switch main').state;
    state = executeCommand(state, 'git merge feature/footer').state;
    expect(stage.evaluate(state, {}).isCleared).toBe(true);
  });

  it('Stage 2-3: hotfix ブランチで税率修正→マージ→git branch -d で削除してクリア', () => {
    const stage = getStageById('2-3')!;
    let state = stage.createInitialState();
    state = executeCommand(state, 'git switch -c hotfix/tax-rate').state;
    state = writeWorkingFile(state, 'tax.ts', 'export const TAX_RATE = 0.10;\n');
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "fix: 税率10%"').state;
    state = executeCommand(state, 'git switch main').state;
    state = executeCommand(state, 'git merge hotfix/tax-rate').state;
    expect(stage.evaluate(state, {}).isCleared).toBe(false);

    state = executeCommand(state, 'git branch -d hotfix/tax-rate').state;
    expect(stage.evaluate(state, {}).isCleared).toBe(true);
  });
});

describe('World 3（3-1〜3-3 開発者ロール）自動クリア判定とBotイベント', () => {
  it('Stage 3-1: 初Push → PR作成 → Bot自動マージでクリア', () => {
    const stage = getStageById('3-1')!;
    let state = stage.createInitialState();
    state = executeCommand(state, 'git switch -c feature/profile').state;
    state = writeWorkingFile(state, 'profile.ts', 'export const DEVELOPER_NAME = "Rei";\n');
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "feat: プロフィール更新"').state;
    state = executeCommand(state, 'git push -u origin feature/profile').state;
    const pr = createPullRequest(state, {
      title: 'feat: プロフィール更新',
      description: '名前を追記',
      baseBranch: 'main',
      headBranch: 'feature/profile',
      author: 'you',
    });
    expect(pr.ok).toBe(true);
    if (!pr.ok) return;
    const bot = stage.onPrCreated!(pr.state, {}, pr.pr.number)!;
    expect(stage.evaluate(bot.state, bot.runtime).isCleared).toBe(true);
  });

  it('Stage 3-2: Push → PR作成 → Bot差し戻し(v1) → 再Push → 自動マージでクリア', () => {
    const stage = getStageById('3-2')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};

    state = executeCommand(state, 'git switch -c feature/api-path').state;
    state = writeWorkingFile(state, 'api.ts', 'export const API_ENDPOINT = "/api/users";\n');
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "feat: APIパス更新"').state;
    state = executeCommand(state, 'git push -u origin feature/api-path').state;
    const pr = createPullRequest(state, {
      title: 'feat: APIパス更新',
      description: 'パス変更',
      baseBranch: 'main',
      headBranch: 'feature/api-path',
      author: 'you',
    });
    if (!pr.ok) throw new Error(pr.error);
    const rej = stage.onPrCreated!(pr.state, runtime, pr.pr.number)!;
    state = rej.state;
    runtime = rej.runtime;

    state = writeWorkingFile(state, 'api.ts', 'export const API_ENDPOINT = "/api/v1/users";\n');
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "fix: v1追加"').state;
    const push2 = executeCommand(state, 'git push');
    const merged = stage.onCommandExecuted!(push2.state, runtime, push2)!;
    expect(stage.evaluate(merged.state, merged.runtime).isCleared).toBe(true);
  });

  it('Stage 3-3: git stash 退避 → PR差し戻し修正＆再Push → main復帰＆stash pop でクリア', () => {
    const stage = getStageById('3-3')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};

    // 未退避のまま switch すると衝突ブロックされる
    expect(executeCommand(state, 'git switch feature/ui-badge').exitCode).toBe(1);

    state = executeCommand(state, 'git stash').state;
    state = executeCommand(state, 'git switch feature/ui-badge').state;
    state = writeWorkingFile(state, 'badge.ts', 'export const BADGE_LABEL = "STABLE";\n');
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "fix: STABLEに変更"').state;
    const pushRes = executeCommand(state, 'git push');
    const botRes = stage.onCommandExecuted!(pushRes.state, runtime, pushRes)!;
    state = botRes.state;
    runtime = botRes.runtime;

    state = executeCommand(state, 'git switch main').state;
    state = executeCommand(state, 'git stash pop').state;
    expect(stage.evaluate(state, runtime).isCleared).toBe(true);
  });
});

describe('World 4（4-1〜4-3 管理者ロール）自動クリア判定とガード', () => {
  it('Stage 4-1: 安全なPRをレビューしてマージでクリア', () => {
    const stage = getStageById('4-1')!;
    const state = stage.createInitialState();
    const merged = mergePullRequest(state, 1, 'you', '管理者');
    expect(merged.ok).toBe(true);
    if (!merged.ok) return;
    expect(stage.evaluate(merged.state, {}).isCleared).toBe(true);
  });

  it('Stage 4-2: CSS PRマージ・秘密鍵PRブロック＆差し戻し→Bot修正後マージでクリア', () => {
    const stage = getStageById('4-2')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};
    const cssPr = state.remote.pullRequests.find((p) => p.headBranch === 'fix/button-style')!;
    const secPr = state.remote.pullRequests.find((p) => p.headBranch === 'feat/payment-api')!;

    expect(stage.beforeMergeGuard!(state, secPr.number).allowed).toBe(false);
    const m1 = mergePullRequest(state, cssPr.number, 'you', '管理者');
    if (!m1.ok) throw new Error(m1.error);
    state = m1.state;

    const rev = addPullRequestReview(state, secPr.number, {
      author: 'you',
      authorRole: '管理者',
      reviewState: 'changes_requested',
      body: '秘密鍵を環境変数へ',
    });
    if (!rev.ok) throw new Error(rev.error);
    const botFix = stage.onPrReviewed!(rev.state, runtime, secPr.number, 'changes_requested')!;
    state = botFix.state;
    runtime = botFix.runtime;

    expect(stage.beforeMergeGuard!(state, secPr.number).allowed).toBe(true);
    const m2 = mergePullRequest(state, secPr.number, 'you', '管理者');
    if (!m2.ok) throw new Error(m2.error);
    expect(stage.evaluate(m2.state, runtime).isCleared).toBe(true);
  });

  it('Stage 4-3: 安全PRマージ・割引バグ差し戻し修正後マージ・core.ts誤削除PRクローズでクリア', () => {
    const stage = getStageById('4-3')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};

    const pr1 = state.remote.pullRequests.find((p) => p.headBranch === 'feat/dark-header')!;
    const pr2 = state.remote.pullRequests.find((p) => p.headBranch === 'fix/discount-calc')!;
    const pr3 = state.remote.pullRequests.find((p) => p.headBranch === 'chore/cleanup-old-files')!;

    expect(stage.beforeMergeGuard!(state, pr2.number).allowed).toBe(false);
    expect(stage.beforeMergeGuard!(state, pr3.number).allowed).toBe(false);

    const m1 = mergePullRequest(state, pr1.number, 'you', '管理者');
    if (!m1.ok) throw new Error(m1.error);
    state = m1.state;

    const rev2 = addPullRequestReview(state, pr2.number, {
      author: 'you',
      authorRole: '管理者',
      reviewState: 'changes_requested',
      body: '割引が加算されています',
    });
    if (!rev2.ok) throw new Error(rev2.error);
    const fix2 = stage.onPrReviewed!(rev2.state, runtime, pr2.number, 'changes_requested')!;
    state = fix2.state;
    runtime = fix2.runtime;

    expect(stage.beforeMergeGuard!(state, pr2.number).allowed).toBe(true);
    const m2 = mergePullRequest(state, pr2.number, 'you', '管理者');
    if (!m2.ok) throw new Error(m2.error);
    state = m2.state;

    const close3 = closePullRequest(state, pr3.number, 'you', '管理者');
    if (!close3.ok) throw new Error(close3.error);
    state = close3.state;

    expect(stage.evaluate(state, runtime).isCleared).toBe(true);
  });
});

describe('World 5（5-1〜5-3 共同開発ロール）自動クリア判定とBotイベント', () => {
  it('Stage 5-1: Push拒否 → git pull origin main で同期 → git push origin main でクリア', () => {
    const stage = getStageById('5-1')!;
    let state = stage.createInitialState();

    state = writeWorkingFile(state, 'README.md', '# Team Sync\n担当メモを追記\n');
    state = executeCommand(state, 'git add .').state;
    state = executeCommand(state, 'git commit -m "docs: メモ追記"').state;

    // リモート先行のため一度拒否される
    expect(executeCommand(state, 'git push').exitCode).toBe(1);

    const pull = executeCommand(state, 'git pull origin main');
    expect(pull.exitCode).toBe(0);
    state = pull.state;

    const push = executeCommand(state, 'git push origin main');
    expect(push.exitCode).toBe(0);
    state = push.state;
    expect(stage.evaluate(state, {}).isCleared).toBe(true);
  });

  it('Stage 5-2: コンフリクト発生 → 解消＆コミット＆Push → PRマージでクリア', () => {
    const stage = getStageById('5-2')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};

    state = executeCommand(state, 'git switch -c feature/release-note').state;
    state = writeWorkingFile(
      state,
      'release.ts',
      'export const APP_TITLE = "GitRole Portal";\nexport const VERSION = "1.9.0";\nexport const RELEASE_NOTE = "新機能を追加";\nexport const TEAM = "core-engineering";\n',
    );
    state = executeCommand(state, 'git add .').state;
    const c1 = executeCommand(state, 'git commit -m "docs: リリースノート更新"');
    const bot = stage.onCommandExecuted!(c1.state, runtime, c1)!;
    state = bot.state;
    runtime = bot.runtime;

    const pull = executeCommand(state, 'git pull origin main');
    expect(pull.exitCode).toBe(1);
    state = pull.state;

    state = writeWorkingFile(
      state,
      'release.ts',
      'export const APP_TITLE = "GitRole Portal";\nexport const VERSION = "1.9.0";\nexport const RELEASE_NOTE = "新機能＋セキュリティ修正を統合";\nexport const TEAM = "core-engineering";\n',
    );
    state = executeCommand(state, 'git add release.ts').state;
    state = executeCommand(state, 'git commit -m "merge: 競合解消"').state;
    state = executeCommand(state, 'git push -u origin feature/release-note').state;

    const pr = createPullRequest(state, {
      title: 'docs: リリースノート統合',
      description: '競合解消済み',
      baseBranch: 'main',
      headBranch: 'feature/release-note',
      author: 'you',
    });
    if (!pr.ok) throw new Error(pr.error);
    const merged = mergePullRequest(pr.state, pr.pr.number, 'you', '共同開発');
    if (!merged.ok) throw new Error(merged.error);
    expect(stage.evaluate(merged.state, runtime).isCleared).toBe(true);
  });

  it('Stage 5-3（最終試練）: 競合解消→PRマージ→main同期→git tag v2.0.0→タグPushで完全制覇', () => {
    const stage = getStageById('5-3')!;
    let state = stage.createInitialState();
    let runtime: StageRuntimeFlags = {};

    state = executeCommand(state, 'git switch -c feature/v2-release').state;
    state = writeWorkingFile(
      state,
      'version.ts',
      'export const APP = "GitRole Quest";\nexport const VERSION = "2.0.0";\nexport const CHANNEL = "stable";\n',
    );
    state = executeCommand(state, 'git add .').state;
    const c1 = executeCommand(state, 'git commit -m "chore: v2.0.0"');
    const bot = stage.onCommandExecuted!(c1.state, runtime, c1)!;
    state = bot.state;
    runtime = bot.runtime;

    const pull = executeCommand(state, 'git pull origin main');
    expect(pull.exitCode).toBe(1);
    state = pull.state;

    state = writeWorkingFile(
      state,
      'version.ts',
      'export const APP = "GitRole Quest";\nexport const VERSION = "2.0.0";\nexport const CHANNEL = "stable";\n',
    );
    state = executeCommand(state, 'git add version.ts').state;
    state = executeCommand(state, 'git commit -m "merge: 競合解消"').state;
    state = executeCommand(state, 'git push -u origin feature/v2-release').state;

    const pr = createPullRequest(state, {
      title: 'release: v2.0.0',
      description: 'v2.0.0 出荷PR',
      baseBranch: 'main',
      headBranch: 'feature/v2-release',
      author: 'you',
    });
    if (!pr.ok) throw new Error(pr.error);
    const merged = mergePullRequest(pr.state, pr.pr.number, 'you', '共同開発');
    if (!merged.ok) throw new Error(merged.error);
    state = merged.state;
    expect(stage.evaluate(state, runtime).isCleared).toBe(false);

    state = executeCommand(state, 'git switch main').state;
    state = executeCommand(state, 'git pull origin main').state;
    state = executeCommand(state, 'git tag v2.0.0').state;
    state = executeCommand(state, 'git push origin v2.0.0').state;

    expect(stage.evaluate(state, runtime).isCleared).toBe(true);
  });
});
