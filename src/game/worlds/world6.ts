import {
  createInitialRepo,
  executeCommand,
  getHeadCommitHash,
  getWorkingTreeStatus,
  writeWorkingFile,
} from '../../git/index.ts';
import {
  countCommitsFromRoot,
  type StageCheckItem,
  type StageDefinition,
  type WorldDefinition,
} from '../stageTypes.ts';

export const WORLD_6: WorldDefinition = {
  id: 6,
  title: 'World 6: 履歴の修復と障害レスキュー',
  subtitle: 'commit --amend・reset --soft・安全な revert・reflog による消えたコミット救出',
  role: 'solo',
  stageIds: ['6-1', '6-2', '6-3', '6-4'],
};

const STAGE_6_1: StageDefinition = {
  id: '6-1',
  code: '6-1',
  worldId: 6,
  stepInWorld: 1,
  number: 21,
  difficulty: 1,
  title: '直前コミットの修正（commit --amend）',
  subtitle: '誤字コミットと入れ忘れた auth.ts を新しいコミットを増やさず1つに修正しよう',
  role: 'solo',
  xpReward: 210,
  repoName: 'amend-clinic',
  defaultTab: 'code',
  commandsLearned: ['git add', 'git commit --amend -m'],
  story:
    '新ワールド **World 6（履歴修復とレスキュー）**！直前のコミットにメッセージ誤字（`feat: ロクイン機能`）があり、さらに必要なファイル `auth.ts` を入れ忘れてしまいました。コミット数を増やさずに、`git add auth.ts` → `git commit --amend -m "feat: ログイン機能を追加"` で直前コミットを綺麗に上書き修正しましょう！',
  clearSummary:
    'Push 前の直前コミットの誤字やファイル入れ忘れを、`git commit --amend` で余計な履歴を増やさず綺麗に直すテクニックを習得しました！',
  hints: [
    'ステップ1: `git status` と `git log --oneline` を確認すると、`auth.ts` が未追跡で、最新コミットに誤字「ロクイン」があります。',
    'ステップ2: `git add auth.ts` で入れ忘れたファイルをステージングします。',
    'ステップ3: `git commit --amend -m "feat: ログイン機能を追加"` を実行すると、コミット数を増やさずに修正されてクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'amend-clinic',
      initialMessage: 'chore: アプリ初期設定',
      files: {
        'index.ts': 'export const APP = "Amend Clinic";\n',
      },
    });
    repo = writeWorkingFile(repo, 'index.ts', 'export const APP = "Amend Clinic";\nexport const AUTH_ENABLED = true;\n');
    repo = executeCommand(repo, 'git add index.ts').state;
    repo = executeCommand(repo, 'git commit -m "feat: ロクイン機能を追加"').state;
    // 入れ忘れたファイル auth.ts がワーキングツリーに残っている
    repo = writeWorkingFile(repo, 'auth.ts', 'export function login(user: string): boolean {\n  return user.length > 0;\n}\n');
    return repo;
  },
  getQuickChips: (state) => {
    const st = getWorkingTreeStatus(state);
    if (st.untracked.includes('auth.ts')) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
        { label: 'git add auth.ts', command: 'git add auth.ts', executeImmediately: true },
      ];
    }
    return [
      { label: 'git commit --amend -m "feat: ログイン機能を追加"', command: 'git commit --amend -m "feat: ログイン機能を追加"', executeImmediately: false },
      { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const mainHash = state.branches['main'];
    const mainCommit = mainHash ? state.commits[mainHash] : undefined;
    const st = getWorkingTreeStatus(state);
    const totalCommits = countCommitsFromRoot(state, mainHash);

    const hasAuth = mainCommit?.tree['auth.ts'] !== undefined;
    const fixedMsg = Boolean(mainCommit && mainCommit.message.includes('ログイン') && !mainCommit.message.includes('ロクイン'));
    const keptCleanHistory = totalCommits === 2; // 初期1件 + amend後の1件

    const items: StageCheckItem[] = [
      { id: 'auth-included', label: 'auth.ts を直前コミットへ取り込む', done: hasAuth },
      { id: 'msg-fixed', label: 'コミットメッセージの誤字を「ログイン」へ修正する', done: fixedMsg },
      { id: 'amended', label: 'git commit --amend でコミット数を2件のまま綺麗に保つ', done: hasAuth && fixedMsg && keptCleanHistory && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_6_2: StageDefinition = {
  id: '6-2',
  code: '6-2',
  worldId: 6,
  stepInWorld: 2,
  number: 22,
  difficulty: 2,
  title: 'コミット巻き戻しと再整理（reset --soft）',
  subtitle: 'wip.ts が混ざった直前コミットを reset --soft HEAD~1 でほどき、正しい変更だけ再コミットしよう',
  role: 'solo',
  xpReward: 230,
  repoName: 'reset-studio',
  defaultTab: 'code',
  commandsLearned: ['git reset --soft HEAD~1', 'git restore --staged', '再コミット'],
  story:
    '直前のコミットに、完成済みの `profile.ts` と一緒に未完成の実験ファイル `wip.ts` まで混ぜてコミットしてしまいました！① `git reset --soft HEAD~1` で編集を消さずに直前コミットだけを取り消し → ② `git restore --staged wip.ts` で実験ファイルをステージから外し → ③ `profile.ts` だけを再コミットしましょう！',
  clearSummary:
    '`git reset --soft HEAD~1` を使えば、ファイル編集を一切失わずにコミットだけをやり直せることをマスターしました！',
  hints: [
    'ステップ1: `git reset --soft HEAD~1` を実行すると、HEAD が1つ前に戻り、`profile.ts` と `wip.ts` がステージ済みの状態になります。',
    'ステップ2: `git restore --staged wip.ts` で未完成の `wip.ts` をステージから外します。',
    'ステップ3: `git commit -m "feat: プロフィール機能を追加"` を実行すれば、`profile.ts` だけが綺麗にコミットされてクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'reset-studio',
      initialMessage: 'chore: スタジオ初期構成',
      files: {
        'profile.ts': 'export const USER_ROLE = "guest";\n',
      },
    });
    repo = writeWorkingFile(repo, 'profile.ts', 'export const USER_ROLE = "member";\n');
    repo = writeWorkingFile(repo, 'wip.ts', '// TODO: 書きかけの実験コード（まだコミットしてはいけない！）\n');
    repo = executeCommand(repo, 'git add .').state;
    repo = executeCommand(repo, 'git commit -m "feat: プロフィール更新（wip混入！）"').state;
    return repo;
  },
  getQuickChips: (state) => {
    const mainCommit = state.commits[state.branches['main']];
    const stillHasWipInCommit = mainCommit?.tree['wip.ts'] !== undefined;
    const st = getWorkingTreeStatus(state);
    if (stillHasWipInCommit) {
      return [
        { label: 'git log --stat -n 2', command: 'git log --stat -n 2', executeImmediately: true },
        { label: 'git reset --soft HEAD~1', command: 'git reset --soft HEAD~1', executeImmediately: true },
      ];
    }
    if (st.staged.some((s) => s.path === 'wip.ts')) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git restore --staged wip.ts', command: 'git restore --staged wip.ts', executeImmediately: true },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git commit -m "feat: プロフィールを更新"', command: 'git commit -m "feat: プロフィールを更新"', executeImmediately: false },
    ];
  },
  evaluate: (state) => {
    const mainHash = state.branches['main'];
    const mainCommit = mainHash ? state.commits[mainHash] : undefined;
    const usedReset = state.reflog.some((e) => e.action === 'reset');
    const cleanProfileCommitted = Boolean(
      mainCommit &&
        mainCommit.parents.length === 1 &&
        (mainCommit.tree['profile.ts'] ?? '').includes('"member"') &&
        mainCommit.tree['wip.ts'] === undefined,
    );
    const wipPreservedLocally = state.workingDir['wip.ts'] !== undefined;

    const items: StageCheckItem[] = [
      { id: 'reset', label: 'git reset --soft HEAD~1 で直前コミットをほどく', done: usedReset },
      { id: 'recommit', label: 'wip.ts を外し、profile.ts のみをコミットする（wip.ts は手元に残す）', done: usedReset && cleanProfileCommitted && wipPreservedLocally },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_6_3: StageDefinition = {
  id: '6-3',
  code: '6-3',
  worldId: 6,
  stepInWorld: 3,
  number: 23,
  difficulty: 2,
  title: '本番障害の安全な打ち消し（git revert）',
  subtitle: 'Push済みのバグコミットを履歴を壊さず git revert HEAD で打ち消して再Pushしよう',
  role: 'solo',
  xpReward: 250,
  repoName: 'incident-ops',
  defaultTab: 'code',
  commandsLearned: ['git show HEAD', 'git revert HEAD', 'git push origin main'],
  story:
    '緊急事態！すでに `origin/main` へ Push された最新コミットに致命的なバグ（`MAX_RETRY = 999999` の無限リトライ設定）が含まれていました！共有済みの `main` で `git reset` を使うとチーム全員の履歴が壊れてしまいます。安全に打ち消しコミットを追加する **`git revert HEAD`** を実行し、`git push origin main` で本番復旧しましょう！',
  clearSummary:
    '共有ブランチに Push 済みのミスは `reset` ではなく `git revert` で「打ち消しの履歴を前に積む」のが鉄則です。安全な障害復旧を習得しました！',
  hints: [
    'ステップ1: `git show HEAD` で直前の障害コミットの内容を確認してみましょう（`MAX_RETRY` が `3` → `999999` になっています）。',
    'ステップ2: `git revert HEAD` を実行すると、履歴を消さずに `MAX_RETRY = 3` へ戻す新しい打ち消しコミットが自動作成されます。',
    'ステップ3: `git push origin main` で打ち消しコミットをリモートへ反映すれば復旧完了・クリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'incident-ops',
      initialMessage: 'chore: 安定版リトライ設定',
      files: {
        'retry.ts': 'export const MAX_RETRY = 3;\nexport const TIMEOUT_MS = 3000;\n',
      },
    });
    repo = writeWorkingFile(
      repo,
      'retry.ts',
      'export const MAX_RETRY = 999999; // 障害原因：無限リトライ事故！\nexport const TIMEOUT_MS = 3000;\n',
    );
    repo = executeCommand(repo, 'git add retry.ts').state;
    repo = executeCommand(repo, 'git commit -m "perf: リトライ上限を大幅緩和"').state;
    repo = executeCommand(repo, 'git push origin main').state;
    return repo;
  },
  getQuickChips: (state) => {
    const reverted = (state.workingDir['retry.ts'] ?? '').includes('MAX_RETRY = 3');
    if (!reverted) {
      return [
        { label: 'git show HEAD', command: 'git show HEAD', executeImmediately: true },
        { label: 'git revert HEAD', command: 'git revert HEAD', executeImmediately: true },
      ];
    }
    return [
      { label: 'git push origin main', command: 'git push origin main', executeImmediately: true },
      { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const localMain = state.branches['main'];
    const remoteMain = state.remote.branches['main'];
    const mainCommit = localMain ? state.commits[localMain] : undefined;
    const remoteTree = remoteMain ? state.remote.commits[remoteMain]?.tree ?? {} : {};
    const didRevert = Boolean(mainCommit && mainCommit.message.startsWith('Revert '));
    const safeLocal = (mainCommit?.tree['retry.ts'] ?? '').includes('MAX_RETRY = 3');
    const pushed = Boolean(localMain && remoteMain && localMain === remoteMain && (remoteTree['retry.ts'] ?? '').includes('MAX_RETRY = 3'));

    const items: StageCheckItem[] = [
      { id: 'revert', label: 'git revert HEAD で履歴を保ったまま打ち消しコミットを作る', done: didRevert && safeLocal },
      { id: 'push', label: 'git push origin main で本番リモートを復旧させる', done: didRevert && pushed },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_6_4: StageDefinition = {
  id: '6-4',
  code: '6-4',
  worldId: 6,
  stepInWorld: 4,
  number: 24,
  difficulty: 3,
  isBoss: true,
  title: '消えたコミットを救出せよ（git reflog）',
  subtitle: '誤った git reset --hard で消えた algorithm.ts のコミットを git reflog から復元しよう',
  role: 'solo',
  xpReward: 290,
  repoName: 'time-machine',
  defaultTab: 'code',
  commandsLearned: ['git reflog', 'git reset --hard <hash>', 'コミット救出'],
  story:
    'World 6 ボス戦！苦労して書き上げた `algorithm.ts` をコミットした直後、誤って `git reset --hard HEAD~1` を実行してしまい、`git log` からもファイル一覧からも消えてしまいました！しかし Git はオブジェクトと移動履歴を覚えています。**`git reflog`** で消えたコミットのハッシュ（または `HEAD@{1}`）を突き止め、`git reset --hard <ハッシュ>` で奇跡的に救出しましょう！',
  clearSummary:
    '一度 `git reset --hard` で消えたように見えるコミットでも、`git reflog` でHEAD履歴を辿れば完全に救出できることを体得し、World 6 を制覇しました！',
  hints: [
    'ステップ1: ターミナルで `git reflog` を実行して、HEAD の過去移動履歴を表示しましょう。',
    'ステップ2: `HEAD@{1}` に「feat: 重要アルゴリズム algorithm.ts を完成」のコミットハッシュが残っています！',
    'ステップ3: `git reset --hard HEAD@{1}`（または表示された7桁ハッシュを指定して `git reset --hard <ハッシュ>`）を実行すれば `algorithm.ts` が復活してクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'time-machine',
      initialMessage: 'chore: リポジトリ初期化',
      files: {
        'README.md': '# Time Machine\n\n消えた algorithm.ts を git reflog で救出してください！\n',
      },
    });
    repo = writeWorkingFile(
      repo,
      'algorithm.ts',
      'export function solveQuest(n: number): number {\n  // 3時間かけて完成させた重要アルゴリズム\n  return n * (n + 1) / 2;\n}\n',
    );
    repo = executeCommand(repo, 'git add algorithm.ts').state;
    repo = executeCommand(repo, 'git commit -m "feat: 重要アルゴリズム algorithm.ts を完成"').state;
    // うっかり reset --hard HEAD~1 を実行してコミットを見失った状態を再現！
    repo = executeCommand(repo, 'git reset --hard HEAD~1').state;
    return repo;
  },
  getQuickChips: (state) => {
    const lostEntry = state.reflog.find((e) => e.message.includes('algorithm.ts'));
    const lostShort = lostEntry ? lostEntry.hash.slice(0, 7) : 'HEAD@{1}';
    return [
      { label: 'git reflog', command: 'git reflog', executeImmediately: true },
      { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
      { label: `git reset --hard ${lostShort}`, command: `git reset --hard ${lostShort}`, executeImmediately: false },
    ];
  },
  onCommandExecuted: (state, runtime, result) => {
    if (result.action === 'reflog') {
      return {
        state,
        runtime: { ...runtime, inspectedHistory: true },
        notifications: [],
      };
    }
    return null;
  },
  evaluate: (state, runtime) => {
    const headHash = getHeadCommitHash(state);
    const headTree = state.commits[headHash]?.tree ?? {};
    const rescued = (headTree['algorithm.ts'] ?? '').includes('solveQuest');
    const st = getWorkingTreeStatus(state);

    const items: StageCheckItem[] = [
      { id: 'reflog', label: 'git reflog で消えたコミットのハッシュを調査する', done: Boolean(runtime.inspectedHistory) || rescued },
      { id: 'rescue', label: '消えた algorithm.ts のコミットを HEAD へ救出・復元する', done: rescued && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_6_STAGES: StageDefinition[] = [
  STAGE_6_1,
  STAGE_6_2,
  STAGE_6_3,
  STAGE_6_4,
];
