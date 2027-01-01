import {
  createInitialRepo,
  executeCommand,
  getWorkingTreeStatus,
  isAncestor,
  writeWorkingFile,
} from '../../git/index.ts';
import {
  countCommitsFromRoot,
  findRootCommitHash,
  type StageCheckItem,
  type StageDefinition,
  type WorldDefinition,
} from '../stageTypes.ts';

export const WORLD_1: WorldDefinition = {
  id: 1,
  title: 'World 1: Gitの基礎と履歴管理',
  subtitle: '編集・差分確認・取消・誤ステージ解除・コミット整理の基礎を固める',
  role: 'solo',
  stageIds: ['1-1', '1-2', '1-3', '1-4'],
};

const STAGE_1_1: StageDefinition = {
  id: '1-1',
  code: '1-1',
  worldId: 1,
  stepInWorld: 1,
  number: 1,
  difficulty: 1,
  title: '状態確認と初コミット',
  subtitle: 'ファイルを編集してステージングし、最初のコミットを記録しよう',
  role: 'solo',
  xpReward: 80,
  repoName: 'hello-git',
  defaultTab: 'code',
  commandsLearned: ['git status', 'git add', 'git commit -m'],
  story:
    'まずは個人開発の基本から！Code タブで `README.md`（または `greeting.js`）を編集して「保存」し、`git add` と `git commit` で変更履歴をリポジトリに刻みましょう。',
  clearSummary:
    '編集（Working Tree）→ ステージング（git add）→ コミット（git commit）という Git の基本3ステップを習得しました！',
  hints: [
    'ステップ1: Code タブで `README.md` を少し書き換えて、緑色の「保存」ボタンを押しましょう。',
    'ステップ2: ターミナルで `git add .`（または `git add README.md`）を実行してステージングします。',
    'ステップ3: `git commit -m "docs: READMEを更新"` を実行するとクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'hello-git',
      initialMessage: 'chore: プロジェクトを初期化',
      files: {
        'README.md':
          '# Hello GitRole Quest\n\nGit の基本操作を体験するリポジトリです。\n\n- TODO: ここに自分の学習目標を書いて保存しよう！\n',
        'greeting.js': 'export function greet(name) {\n  return `こんにちは、${name}さん！`;\n}\n',
      },
    }),
  getQuickChips: (state) => {
    const st = getWorkingTreeStatus(state);
    if (st.staged.length > 0) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git diff --staged', command: 'git diff --staged', executeImmediately: true },
        { label: 'git commit -m "docs: READMEを更新"', command: 'git commit -m "docs: READMEを更新"', executeImmediately: false },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git diff', command: 'git diff', executeImmediately: true },
      { label: 'git add .', command: 'git add .', executeImmediately: true },
      { label: 'git commit -m ""', command: 'git commit -m ""', executeImmediately: false },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const mainHash = state.branches['main'];
    const st = getWorkingTreeStatus(state);
    const hasNewCommit = Boolean(
      rootHash && mainHash && mainHash !== rootHash && isAncestor(state.commits, rootHash, mainHash),
    );
    const hasEdited =
      hasNewCommit || st.unstaged.length > 0 || st.staged.length > 0 || st.untracked.length > 0;
    const hasStaged = hasNewCommit || st.staged.length > 0;

    const items: StageCheckItem[] = [
      { id: 'edit', label: 'Code タブでファイルを編集して保存する', done: hasEdited },
      { id: 'add', label: 'git add で変更をステージングする', done: hasStaged },
      { id: 'commit', label: 'git commit -m "..." でコミットを完了する（未コミット残なし）', done: hasNewCommit && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_1_2: StageDefinition = {
  id: '1-2',
  code: '1-2',
  worldId: 1,
  stepInWorld: 2,
  number: 2,
  difficulty: 1,
  title: '差分確認と不要変更の取り消し',
  subtitle: 'git diff で変更を見極め、不要なデバッグ行を git restore で取り消そう',
  role: 'solo',
  xpReward: 90,
  repoName: 'clean-commit',
  defaultTab: 'code',
  commandsLearned: ['git diff', 'git restore', 'git add <file>'],
  story:
    'すでに手元で2つのファイル（`price.js` と `debug.js`）が変更されています。`git diff` で中身を確認すると、`price.js` は正しい消費税計算の修正ですが、`debug.js` には不要な `DEBUG_TEST_LOG` が混入しています！`git restore debug.js` で不要変更を取り消し、`price.js` だけをコミットしましょう。',
  clearSummary:
    '何でも `git add .` するのではなく、`git diff` で差分を確認し、不要な変更を `git restore` で安全に取り消すプロの基本習慣を身につけました！',
  hints: [
    'ステップ1: ターミナルで `git diff` を実行して、`price.js` と `debug.js` の変更内容を見比べましょう。',
    'ステップ2: `git restore debug.js` を実行すると、`debug.js` の不要なデバッグ出力が元の状態に戻ります。',
    'ステップ3: `git add price.js` → `git commit -m "fix: 税込価格の計算を追加"` を実行すればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'clean-commit',
      initialMessage: 'chore: 価格計算モジュールを初期化',
      files: {
        'price.js': 'export function calcTotal(price) {\n  return price;\n}\n',
        'debug.js': 'export const LOG_LEVEL = "warn";\n',
      },
    });
    repo = writeWorkingFile(
      repo,
      'price.js',
      'export function calcTotal(price) {\n  return Math.round(price * 1.1);\n}\n',
    );
    repo = writeWorkingFile(
      repo,
      'debug.js',
      'export const LOG_LEVEL = "warn";\nconsole.log("DEBUG_TEST_LOG: 消し忘れデバッグ出力");\n',
    );
    return repo;
  },
  getQuickChips: (state) => {
    const debugHasJunk = (state.workingDir['debug.js'] ?? '').includes('DEBUG_TEST_LOG');
    if (debugHasJunk) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git diff', command: 'git diff', executeImmediately: true },
        { label: 'git restore debug.js', command: 'git restore debug.js', executeImmediately: true },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git add price.js', command: 'git add price.js', executeImmediately: true },
      { label: 'git commit -m "fix: 税込計算を実装"', command: 'git commit -m "fix: 税込計算を実装"', executeImmediately: false },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const mainHash = state.branches['main'];
    const mainTree = mainHash ? state.commits[mainHash]?.tree ?? {} : {};
    const st = getWorkingTreeStatus(state);

    const debugRestored = !(state.workingDir['debug.js'] ?? '').includes('DEBUG_TEST_LOG');
    const priceCommitted = Boolean(
      rootHash &&
        mainHash &&
        mainHash !== rootHash &&
        (mainTree['price.js'] ?? '').includes('1.1') &&
        !(mainTree['debug.js'] ?? '').includes('DEBUG_TEST_LOG'),
    );

    const items: StageCheckItem[] = [
      { id: 'restore', label: 'git restore debug.js で不要なデバッグ出力を取り消す', done: debugRestored },
      { id: 'commit', label: 'price.js の修正だけをコミットする', done: priceCommitted },
      { id: 'clean', label: 'ワーキングツリーをクリーンな状態にする', done: priceCommitted && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_1_3: StageDefinition = {
  id: '1-3',
  code: '1-3',
  worldId: 1,
  stepInWorld: 3,
  number: 3,
  difficulty: 2,
  title: '誤ステージの解除と選択コミット',
  subtitle: '間違えて git add した機密メモを git restore --staged で外してからコミットしよう',
  role: 'solo',
  xpReward: 100,
  repoName: 'stage-guard',
  defaultTab: 'code',
  commandsLearned: ['git diff --staged', 'git restore --staged', 'git commit -m'],
  story:
    'うっかり `git add .` を実行してしまい、正しい機能ファイル `feature.ts` と一緒にローカル専用メモ `local-secret.txt` までステージングされてしまいました！`git restore --staged local-secret.txt` でステージから外し、`feature.ts` だけを安全にコミットしましょう。',
  clearSummary:
    'ステージに載せてしまった後でも `git diff --staged` で確認し、`git restore --staged` でファイル本体を消さずにステージ解除できることを体得しました！',
  hints: [
    'ステップ1: `git status` や `git diff --staged` でステージ済みのファイルを確認します（`local-secret.txt` が混ざっています！）。',
    'ステップ2: `git restore --staged local-secret.txt` でステージから外します（手元のファイル自体は消えません）。',
    'ステップ3: `git commit -m "feat: ダークモード設定を追加"` を実行すれば、`feature.ts` だけがコミットされてクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'stage-guard',
      initialMessage: 'chore: アプリ設定の初期版',
      files: {
        'feature.ts': 'export const DARK_MODE = false;\n',
      },
    });
    repo = writeWorkingFile(repo, 'feature.ts', 'export const DARK_MODE = true;\n');
    repo = writeWorkingFile(
      repo,
      'local-secret.txt',
      'PERSONAL_MEMO: テスト用パスワード=demo-pass-123（絶対にコミットしない！）\n',
    );
    // すでに両方誤ってステージングされた状態からスタート
    repo = executeCommand(repo, 'git add .').state;
    return repo;
  },
  getQuickChips: (state) => {
    const st = getWorkingTreeStatus(state);
    const secretStaged = st.staged.some((s) => s.path === 'local-secret.txt');
    if (secretStaged) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git diff --staged', command: 'git diff --staged', executeImmediately: true },
        { label: 'git restore --staged local-secret.txt', command: 'git restore --staged local-secret.txt', executeImmediately: true },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git commit -m "feat: ダークモードを有効化"', command: 'git commit -m "feat: ダークモードを有効化"', executeImmediately: false },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const mainHash = state.branches['main'];
    const mainTree = mainHash ? state.commits[mainHash]?.tree ?? {} : {};
    const st = getWorkingTreeStatus(state);

    const secretUnstaged = !st.staged.some((s) => s.path === 'local-secret.txt');
    const featureCommittedSafely = Boolean(
      rootHash &&
        mainHash &&
        mainHash !== rootHash &&
        (mainTree['feature.ts'] ?? '').includes('true') &&
        mainTree['local-secret.txt'] === undefined,
    );

    const items: StageCheckItem[] = [
      { id: 'unstage', label: 'git restore --staged local-secret.txt でステージから外す', done: secretUnstaged },
      { id: 'commit', label: 'feature.ts のみをコミットし、local-secret.txt を履歴へ含めない', done: featureCommittedSafely },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_1_4: StageDefinition = {
  id: '1-4',
  code: '1-4',
  worldId: 1,
  stepInWorld: 4,
  number: 4,
  difficulty: 3,
  isBoss: true,
  title: '新規ファイルと「1コミット1目的」整理',
  subtitle: '新規ファイル追加と既存ドキュメント更新を2つの独立したコミットに分けよう',
  role: 'solo',
  xpReward: 120,
  repoName: 'docs-craft',
  defaultTab: 'code',
  commandsLearned: ['新規ファイル作成', 'git add <file>', '複数コミット整理'],
  story:
    'World 1 の総仕上げ！変更の種類ごとにコミットを分けると履歴が読みやすくなります。① Code タブの「新規ファイル」から `CHANGELOG.md` を作成してコミットし、② `README.md` も更新して別のコミットとして記録しましょう（合計2コミット追加）。',
  clearSummary:
    '新規ファイルの追跡（Untracked → Staged → Committed）と「1コミット1目的」の履歴整理をマスターし、World 1 を完全制覇しました！',
  hints: [
    'ステップ1: Code タブ右上の「新規ファイル」ボタンで `CHANGELOG.md` を作成して保存 → `git add CHANGELOG.md` → `git commit -m "docs: CHANGELOGを追加"`。',
    'ステップ2: 続けて `README.md` を編集・保存 → `git add README.md` → `git commit -m "docs: READMEを更新"` を実行します。',
    'ステップ3: `git log --oneline` で初期コミットに加えて2件以上のコミットが積まれていればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'docs-craft',
      initialMessage: 'chore: ドキュメントリポジトリを作成',
      files: {
        'README.md': '# Docs Craft\n\nプロジェクトの概要をここに追記してください。\n',
      },
    }),
  getQuickChips: (state) => {
    const hasChangelog = state.workingDir['CHANGELOG.md'] !== undefined;
    if (!hasChangelog) {
      return [
        { label: 'git status', command: 'git status', executeImmediately: true },
        { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
      ];
    }
    return [
      { label: 'git status', command: 'git status', executeImmediately: true },
      { label: 'git add CHANGELOG.md', command: 'git add CHANGELOG.md', executeImmediately: true },
      { label: 'git add README.md', command: 'git add README.md', executeImmediately: true },
      { label: 'git commit -m "docs: "', command: 'git commit -m "docs: "', executeImmediately: false },
      { label: 'git log --oneline', command: 'git log --oneline', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const rootReadme = rootHash ? state.commits[rootHash]?.tree['README.md'] ?? '' : '';
    const mainHash = state.branches['main'];
    const mainTree = mainHash ? state.commits[mainHash]?.tree ?? {} : {};
    const st = getWorkingTreeStatus(state);
    const commitCount = countCommitsFromRoot(state, mainHash);

    const hasChangelogCommitted = mainTree['CHANGELOG.md'] !== undefined;
    const hasReadmeUpdated = mainTree['README.md'] !== rootReadme;
    const hasTwoNewCommits = commitCount >= 3;

    const items: StageCheckItem[] = [
      { id: 'changelog', label: '新規ファイル CHANGELOG.md を作成してコミットする', done: hasChangelogCommitted },
      { id: 'readme', label: 'README.md を更新してコミットする', done: hasReadmeUpdated },
      { id: 'two-commits', label: '2回以上のコミットに分けて記録し、クリーン状態にする', done: hasTwoNewCommits && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_1_STAGES: StageDefinition[] = [
  STAGE_1_1,
  STAGE_1_2,
  STAGE_1_3,
  STAGE_1_4,
];
