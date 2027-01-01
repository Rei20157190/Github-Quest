import {
  createInitialRepo,
  executeCommand,
  getCurrentBranch,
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

export const WORLD_2: WorldDefinition = {
  id: 2,
  title: 'World 2: ブランチ戦略と統合',
  subtitle: 'Fast-Forward・3-wayマージ・git mv/rm 整理・ホットフィックスと削除',
  role: 'solo',
  stageIds: ['2-1', '2-2', '2-3', '2-4'],
};

const STAGE_2_1: StageDefinition = {
  id: '2-1',
  code: '2-1',
  worldId: 2,
  stepInWorld: 1,
  number: 5,
  difficulty: 1,
  title: 'ブランチ作成とFast-Forwardマージ',
  subtitle: '新ブランチで機能を開発し、main ブランチへ安全に統合しよう',
  role: 'solo',
  xpReward: 120,
  repoName: 'feature-lab',
  defaultTab: 'code',
  commandsLearned: ['git switch -c', 'git switch main', 'git merge'],
  story:
    'World 2 はブランチ運用！`main` を直接変更せず、`git switch -c feature/greeting` で作業ブランチを作って `app.ts` を編集・コミットし、`main` へ戻って Fast-Forward マージを行いましょう。',
  clearSummary:
    '作業ブランチを分けて開発し、`main` へ安全に統合する Fast-Forward マージの基本を習得しました！',
  hints: [
    'ステップ1: `git switch -c feature/greeting` を実行して新ブランチを作成・移動します。',
    'ステップ2: Code タブで `app.ts` を編集・保存 → `git add .` → `git commit -m "feat: 挨拶を更新"`。',
    'ステップ3: `git switch main` → `git merge feature/greeting` で統合すればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'feature-lab',
      initialMessage: 'chore: 初期アプリをセットアップ',
      files: {
        'app.ts':
          'export const APP_NAME = "Feature Lab";\n\nexport function getGreeting(): string {\n  return "ようこそ！";\n}\n',
        'README.md': '# Feature Lab\n\n新ブランチを作成して app.ts を編集し、main へマージしましょう。\n',
      },
    }),
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    const featureBranches = Object.keys(state.branches).filter((b) => b !== 'main');
    const targetFeature = featureBranches[0] ?? 'feature/greeting';
    if (current === 'main' && featureBranches.length === 0) {
      return [
        { label: 'git switch -c feature/greeting', command: 'git switch -c feature/greeting', executeImmediately: true },
        { label: 'git branch', command: 'git branch', executeImmediately: true },
      ];
    }
    if (current !== 'main') {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "feat: 挨拶を更新"', command: 'git commit -m "feat: 挨拶を更新"', executeImmediately: false },
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
      ];
    }
    return [
      { label: `git merge ${targetFeature}`, command: `git merge ${targetFeature}`, executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const rootHash = findRootCommitHash(state);
    const current = getCurrentBranch(state);
    const st = getWorkingTreeStatus(state);
    const featureBranches = Object.keys(state.branches).filter((b) => b !== 'main');
    const advanced = featureBranches.filter((b) => rootHash && state.branches[b] !== rootHash);
    const mainHash = state.branches['main'];
    const mergedIntoMain = Boolean(
      current === 'main' &&
        st.isClean &&
        mainHash &&
        advanced.some((b) => isAncestor(state.commits, state.branches[b], mainHash)),
    );

    const items: StageCheckItem[] = [
      { id: 'branch', label: 'main 以外の作業ブランチを作成する（git switch -c）', done: featureBranches.length > 0 },
      { id: 'commit', label: '作業ブランチで変更をコミットする', done: advanced.length > 0 },
      { id: 'merge', label: 'main に切り替えて作業ブランチをマージする', done: mergedIntoMain },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_2_2: StageDefinition = {
  id: '2-2',
  code: '2-2',
  worldId: 2,
  stepInWorld: 2,
  number: 6,
  difficulty: 2,
  title: '枝分かれ開発と3-wayマージ',
  subtitle: '並行して進んだ2つのブランチを統合し、2親のマージコミットを作ろう',
  role: 'solo',
  xpReward: 140,
  repoName: 'parallel-ui',
  defaultTab: 'code',
  commandsLearned: ['git switch', '3-way git merge', 'Commits DAG確認'],
  story:
    'すでに `main`（`header.ts` 追加済）と `feature/footer`（`footer.ts` 追加済）の2ブランチが枝分かれしています！`git switch feature/footer` で `footer.ts` を編集・コミットし、その後 `main` へ戻って `git merge feature/footer` で3-wayマージを完成させましょう。',
  clearSummary:
    'Fast-Forwardできない枝分かれ履歴を3-wayマージで合流し、2つの親を持つマージコミットをDAGに記録しました！',
  hints: [
    'ステップ1: `git switch feature/footer` でフッター作業ブランチへ移動します。',
    'ステップ2: Code タブで `footer.ts` を少し編集・保存 → `git add .` → `git commit -m "feat: フッター文言を仕上げる"`。',
    'ステップ3: `git switch main` → `git merge feature/footer` で3-wayマージコミットを作ればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'parallel-ui',
      initialMessage: 'chore: レイアウト土台を作成',
      files: { 'index.ts': 'export const SITE = "Parallel UI";\n' },
    });
    repo = executeCommand(repo, 'git switch -c feature/footer', 'teammate-ui').state;
    repo = writeWorkingFile(repo, 'footer.ts', 'export const FOOTER_TEXT = "GitRole Footer";\n');
    repo = executeCommand(repo, 'git add .', 'teammate-ui').state;
    repo = executeCommand(repo, 'git commit -m "feat: footerコンポーネントを追加"', 'teammate-ui').state;

    repo = executeCommand(repo, 'git switch main', 'teammate-ui').state;
    repo = writeWorkingFile(repo, 'header.ts', 'export const HEADER_TITLE = "GitRole Header";\n');
    repo = executeCommand(repo, 'git add .', 'teammate-ui').state;
    repo = executeCommand(repo, 'git commit -m "feat: headerコンポーネントを追加"', 'teammate-ui').state;
    return repo;
  },
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    if (current === 'feature/footer') {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "feat: フッター文言を更新"', command: 'git commit -m "feat: フッター文言を更新"', executeImmediately: false },
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
      ];
    }
    return [
      { label: 'git switch feature/footer', command: 'git switch feature/footer', executeImmediately: true },
      { label: 'git merge feature/footer', command: 'git merge feature/footer', executeImmediately: true },
      { label: 'git log --oneline --graph --all', command: 'git log --oneline --graph --all', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const current = getCurrentBranch(state);
    const st = getWorkingTreeStatus(state);
    const footerTip = state.branches['feature/footer'];
    const mainTip = state.branches['main'];
    const addedFooterCommit = countCommitsFromRoot(state, footerTip) >= 3;
    const mainCommit = mainTip ? state.commits[mainTip] : undefined;
    const has3WayMerge = Boolean(
      mainCommit &&
        mainCommit.parents.length >= 2 &&
        footerTip &&
        isAncestor(state.commits, footerTip, mainTip) &&
        mainCommit.tree['header.ts'] !== undefined &&
        mainCommit.tree['footer.ts'] !== undefined,
    );

    const items: StageCheckItem[] = [
      { id: 'footer-commit', label: 'feature/footer ブランチで footer.ts を更新・コミットする', done: addedFooterCommit },
      { id: 'merge-3way', label: 'main へ切り替えて git merge feature/footer で3-wayマージする', done: current === 'main' && has3WayMerge && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_2_3: StageDefinition = {
  id: '2-3',
  code: '2-3',
  worldId: 2,
  stepInWorld: 3,
  number: 7,
  difficulty: 2,
  title: 'ファイル移動・削除のGit管理（mv / rm）',
  subtitle: '作業ブランチで git mv と git rm を使ってリポジトリ構造を綺麗に整えよう',
  role: 'solo',
  xpReward: 150,
  repoName: 'refactor-kit',
  defaultTab: 'code',
  commandsLearned: ['git mv', 'git rm', 'git merge'],
  story:
    'リポジトリ内のファイル整理ミッション！新ブランチ（例: `chore/cleanup`）を作成し、① `git mv old_utils.ts utils.ts` でファイル名を変更、② 不要な `legacy.tmp` を `git rm legacy.tmp` で削除してコミット、③ `main` へマージして仕上げましょう！',
  clearSummary:
    '`git mv`（リネーム＋ステージ）と `git rm`（削除＋ステージ）を使いこなし、ファイル構造の変更を綺麗に履歴へ残せました！',
  hints: [
    'ステップ1: `git switch -c chore/cleanup` で整理用ブランチを作成します。',
    'ステップ2: `git mv old_utils.ts utils.ts` と `git rm legacy.tmp` を実行し、`git commit -m "chore: ユーティリティ名を整理し不要ファイルを削除"` でコミットします。',
    'ステップ3: `git switch main` → `git merge chore/cleanup` で `main` へ統合すればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'refactor-kit',
      initialMessage: 'chore: リファクタ対象リポジトリを初期化',
      files: {
        'old_utils.ts': 'export function formatYen(v: number): string {\n  return `¥${v.toLocaleString()}`;\n}\n',
        'legacy.tmp': '// 昔の仮ファイル（削除対象）\n',
        'README.md': '# Refactor Kit\n\nold_utils.ts を utils.ts に改名し、legacy.tmp を削除して main へマージしましょう。\n',
      },
    }),
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    const others = Object.keys(state.branches).filter((b) => b !== 'main');
    if (current === 'main' && others.length === 0) {
      return [
        { label: 'git switch -c chore/cleanup', command: 'git switch -c chore/cleanup', executeImmediately: true },
        { label: 'ls', command: 'ls', executeImmediately: true },
      ];
    }
    if (current !== 'main') {
      return [
        { label: 'git mv old_utils.ts utils.ts', command: 'git mv old_utils.ts utils.ts', executeImmediately: true },
        { label: 'git rm legacy.tmp', command: 'git rm legacy.tmp', executeImmediately: true },
        { label: 'git commit -m "chore: ファイル整理"', command: 'git commit -m "chore: ファイル整理"', executeImmediately: false },
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
      ];
    }
    return [
      { label: `git merge ${others[0]}`, command: `git merge ${others[0]}`, executeImmediately: true },
      { label: 'ls', command: 'ls', executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const current = getCurrentBranch(state);
    const st = getWorkingTreeStatus(state);
    const mainHash = state.branches['main'];
    const mainTree = mainHash ? state.commits[mainHash]?.tree ?? {} : {};
    const hasBranch = Object.keys(state.branches).some((b) => b !== 'main');

    const renamed = state.workingDir['utils.ts'] !== undefined && state.workingDir['old_utils.ts'] === undefined;
    const removed = state.workingDir['legacy.tmp'] === undefined;
    const mergedClean =
      current === 'main' &&
      st.isClean &&
      mainTree['utils.ts'] !== undefined &&
      mainTree['old_utils.ts'] === undefined &&
      mainTree['legacy.tmp'] === undefined;

    const items: StageCheckItem[] = [
      { id: 'branch', label: '整理用の作業ブランチを作成する', done: hasBranch || mergedClean },
      { id: 'mv-rm', label: 'old_utils.ts → utils.ts に改名し、legacy.tmp を削除する', done: renamed && removed },
      { id: 'merge', label: 'コミットして main へマージ完了する', done: mergedClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_2_4: StageDefinition = {
  id: '2-4',
  code: '2-4',
  worldId: 2,
  stepInWorld: 4,
  number: 8,
  difficulty: 3,
  isBoss: true,
  title: '緊急ホットフィックスとブランチ後片付け',
  subtitle: 'hotfixブランチで消費税率バグを修正・マージし、不要ブランチを -d で削除しよう',
  role: 'solo',
  xpReward: 170,
  repoName: 'billing-core',
  defaultTab: 'code',
  commandsLearned: ['git switch -c hotfix/...', 'git merge', 'git branch -d'],
  story:
    'World 2 ボス戦！本番コード `tax.ts` の税率が `0.08` のままになっているバグが見つかりました。緊急ブランチ（例: `hotfix/tax-rate`）を作成して `0.10` に修正＆コミット → `main` へマージ → 最後にマージ済みの不要ブランチを `git branch -d` で綺麗に削除しましょう！',
  clearSummary:
    'ホットフィックスの作成→マージ→`git branch -d` による後片付けまで一貫して実行し、World 2 を完全攻略しました！',
  hints: [
    'ステップ1: `git switch -c hotfix/tax-rate` を実行して修正用ブランチを作ります。',
    'ステップ2: Code タブで `tax.ts` の `0.08` を `0.10` に変更して保存 → `git add .` → `git commit -m "fix: 税率を10%に修正"`。',
    'ステップ3: `git switch main` → `git merge hotfix/tax-rate` → `git branch -d hotfix/tax-rate` で不要ブランチを削除すればクリアです！',
  ],
  createInitialState: () =>
    createInitialRepo({
      repoName: 'billing-core',
      initialMessage: 'chore: 課金計算コアを初期化',
      files: {
        'tax.ts': '// 消費税率（バグ: 10% = 0.10 に修正が必要！）\nexport const TAX_RATE = 0.08;\n',
        'README.md': '# Billing Core\n\nhotfix ブランチで税率バグを修正し、main へマージ後にブランチを削除してください。\n',
      },
    }),
  getQuickChips: (state) => {
    const current = getCurrentBranch(state);
    const others = Object.keys(state.branches).filter((b) => b !== 'main');
    const target = others[0] ?? 'hotfix/tax-rate';
    if (current === 'main' && others.length === 0) {
      return [
        { label: 'git switch -c hotfix/tax-rate', command: 'git switch -c hotfix/tax-rate', executeImmediately: true },
        { label: 'git branch', command: 'git branch', executeImmediately: true },
      ];
    }
    if (current !== 'main') {
      return [
        { label: 'git add .', command: 'git add .', executeImmediately: true },
        { label: 'git commit -m "fix: 税率を0.10へ修正"', command: 'git commit -m "fix: 税率を0.10へ修正"', executeImmediately: false },
        { label: 'git switch main', command: 'git switch main', executeImmediately: true },
      ];
    }
    const mainFixed = (state.commits[state.branches['main']]?.tree['tax.ts'] ?? '').includes('0.10');
    if (mainFixed && others.length > 0) {
      return [
        { label: `git branch -d ${target}`, command: `git branch -d ${target}`, executeImmediately: true },
        { label: 'git branch', command: 'git branch', executeImmediately: true },
      ];
    }
    return [
      { label: `git merge ${target}`, command: `git merge ${target}`, executeImmediately: true },
      { label: `git branch -d ${target}`, command: `git branch -d ${target}`, executeImmediately: true },
    ];
  },
  evaluate: (state) => {
    const current = getCurrentBranch(state);
    const st = getWorkingTreeStatus(state);
    const mainHash = state.branches['main'];
    const mainTax = mainHash ? state.commits[mainHash]?.tree['tax.ts'] ?? '' : '';
    const fixedOnMain = mainTax.includes('0.10') && !mainTax.includes('0.08');
    const createdAnyOtherBranch =
      Object.keys(state.branches).some((b) => b !== 'main') || state.deletedBranches.length > 0;
    const cleanedUpBranch =
      state.deletedBranches.length > 0 && Object.keys(state.branches).every((b) => b === 'main');

    const items: StageCheckItem[] = [
      { id: 'hotfix', label: 'hotfix 用ブランチを作成して tax.ts を 0.10 に修正・コミットする', done: createdAnyOtherBranch && (fixedOnMain || (state.workingDir['tax.ts'] ?? '').includes('0.10')) },
      { id: 'merge', label: 'main へ切り替えて修正をマージする', done: current === 'main' && fixedOnMain && st.isClean },
      { id: 'delete', label: 'マージ済みの作業ブランチを git branch -d で削除する', done: current === 'main' && fixedOnMain && cleanedUpBranch && st.isClean },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_2_STAGES: StageDefinition[] = [
  STAGE_2_1,
  STAGE_2_2,
  STAGE_2_3,
  STAGE_2_4,
];
