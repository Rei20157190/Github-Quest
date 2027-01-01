import {
  addPullRequestReview,
  commitDirectlyToRemote,
  createInitialRepo,
  createPullRequest,
} from '../../git/index.ts';
import type { StageCheckItem, StageDefinition, WorldDefinition } from '../stageTypes.ts';

export const WORLD_4: WorldDefinition = {
  id: 4,
  title: 'World 4: 管理者ロール（レビュー・リポジトリ保護）',
  subtitle: 'Unified Diff精査・秘密鍵流出阻止・XSS脆弱性検閲・3件PRトリアージ',
  role: 'maintainer',
  stageIds: ['4-1', '4-2', '4-3', '4-4'],
};

const STAGE_4_1: StageDefinition = {
  id: '4-1',
  code: '4-1',
  worldId: 4,
  stepInWorld: 1,
  number: 13,
  difficulty: 1,
  title: 'はじめてのPRレビュー＆マージ',
  subtitle: '管理者ロールに切り替え、届いたPRの差分を精査して安全にマージしよう',
  role: 'maintainer',
  xpReward: 160,
  repoName: 'docs-portal',
  defaultTab: 'pulls',
  commandsLearned: ['Files changed確認', 'Merge pull request'],
  story:
    'World 4 からは「管理者ロール（守る側）」へ役割チェンジ！開発者 `dev-hanako` から PR #1 が届いています。必ず `Files changed` タブで行番号付きの Unified Diff を確認し、問題がなければ `Merge pull request` で `main` へ取り込みましょう。',
  clearSummary:
    '管理者として PR の差分（Files changed）を読み取り、安全性を確認してからマージする基本レビュー操作を習得しました！',
  hints: [
    'ステップ1: Pull requests タブに表示されている PR #1 をクリックして開きます。',
    'ステップ2: `Files changed` サブタブで変更内容に不審な点がないか確認します。',
    'ステップ3: 問題ないことが確認できたら、緑色の「Merge pull request」ボタンを押せばクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'docs-portal',
      initialMessage: 'chore: ドキュメントポータル初期版',
      files: {
        'README.md': '# Docs Portal\n\n開発ガイドポータルです。\n',
        'theme.css': 'body {\n  font-size: 14px;\n}\n',
      },
    });
    repo = commitDirectlyToRemote(repo, {
      branch: 'docs/add-quickstart',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'docs: クイックスタート手順をREADMEへ追記',
      patchFiles: {
        'README.md':
          '# Docs Portal\n\n開発ガイドポータルです。\n\n## クイックスタート\n1. `npm install`\n2. `npm run dev`\n',
      },
    }).state;
    const pr = createPullRequest(repo, {
      title: 'docs: クイックスタート手順をREADMEへ追記',
      description: '新規メンバー向けにセットアップ手順を追記しました。ご確認お願いします！',
      baseBranch: 'main',
      headBranch: 'docs/add-quickstart',
      author: 'dev-hanako',
    });
    if (pr.ok) repo = pr.state;
    return repo;
  },
  getQuickChips: () => [
    { label: 'git fetch', command: 'git fetch', executeImmediately: true },
    { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
  ],
  evaluate: (state) => {
    const pr = state.remote.pullRequests[0];
    const merged = pr?.status === 'merged';
    const items: StageCheckItem[] = [
      { id: 'merge-pr1', label: 'PR #1 の差分を確認し Merge pull request でマージする', done: merged },
    ];
    return { items, isCleared: merged };
  },
};

const STAGE_4_2: StageDefinition = {
  id: '4-2',
  code: '4-2',
  worldId: 4,
  stepInWorld: 2,
  number: 14,
  difficulty: 2,
  title: '秘密鍵流出を阻止せよ（セキュリティ検閲）',
  subtitle: '安全なCSS修正はマージし、秘密鍵直書きPRを見抜いて差し戻そう',
  role: 'maintainer',
  xpReward: 210,
  repoName: 'shop-frontend',
  defaultTab: 'pulls',
  commandsLearned: ['Files changed', 'Request changes', '再レビュー＆マージ'],
  story:
    '2件のPRが届いています！両方の `Files changed` を必ずチェックしましょう。安全なCSS修正PR（#1）はそのままマージし、本番用の秘密鍵が直書きされている危険なPR（#2）は `Request changes` で差し戻し、開発者Botの修正再Pushを確認してから安全にマージしてください！',
  clearSummary:
    '管理者として Unified Diff から秘密鍵の直書きを見抜き、セキュリティ事故を未然に防ぐコードレビューを実践できました！',
  hints: [
    'ステップ1: PR #1（ボタンCSS修正）を開き、`Files changed` で安全を確認したら「Merge pull request」でマージします。',
    'ステップ2: PR #2（決済API設定）の `Files changed` を開くと `STRIPE_SECRET_KEY = "sk_live_..."` が直書きされています。「Request changes」で修正を依頼しましょう。',
    'ステップ3: `dev-taro` Bot が環境変数参照へ直したコミットを再Pushします。差分を再確認して「Merge pull request」を押せばクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'shop-frontend',
      initialMessage: 'chore: ショップフロントエンド初期構築',
      files: {
        'styles.css':
          '.buy-button {\n  background-color: #238636;\n  color: #ffffff;\n  padding: 8px 14px;\n  border-radius: 6px;\n}\n',
        'config.ts': 'export const SHOP_NAME = "GitRole Store";\nexport const CURRENCY = "JPY";\n',
        'README.md': '# Shop Frontend\n\n管理者ロールとして 2 件の PR をレビューしてください。\n',
      },
    });
    repo = commitDirectlyToRemote(repo, {
      branch: 'fix/button-style',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'fix: 購入ボタンのホバー視認性と余白を改善',
      patchFiles: {
        'styles.css':
          '.buy-button {\n  background-color: #238636;\n  color: #ffffff;\n  padding: 10px 18px;\n  border-radius: 6px;\n  font-weight: 600;\n}\n\n.buy-button:hover {\n  background-color: #2ea043;\n}\n',
      },
    }).state;
    const pr1 = createPullRequest(repo, {
      title: 'fix: 購入ボタンのホバー視認性と余白を改善',
      description: '購入ボタンの視認性とホバー演出を改善しました。CSS のみの変更です。',
      baseBranch: 'main',
      headBranch: 'fix/button-style',
      author: 'dev-hanako',
    });
    if (pr1.ok) repo = pr1.state;

    repo = commitDirectlyToRemote(repo, {
      branch: 'feat/payment-api',
      fromBranch: 'main',
      author: 'dev-taro',
      message: 'feat: 決済APIクライアントの設定を追加',
      patchFiles: {
        'config.ts':
          'export const SHOP_NAME = "GitRole Store";\nexport const CURRENCY = "JPY";\n\n// 決済API接続設定\nexport const PAYMENT_API_URL = "https://api.example-shop.jp/v1/payments";\nexport const STRIPE_SECRET_KEY = "sk_live_98a7f6d5e4c3b2a1_DO_NOT_COMMIT";\n',
      },
    }).state;
    const pr2 = createPullRequest(repo, {
      title: 'feat: 決済APIクライアントの設定を追加',
      description: '決済APIの接続設定を config.ts に追加しました。問題なければマージお願いします！',
      baseBranch: 'main',
      headBranch: 'feat/payment-api',
      author: 'dev-taro',
    });
    if (pr2.ok) repo = pr2.state;
    return repo;
  },
  getQuickChips: () => [
    { label: 'git fetch', command: 'git fetch', executeImmediately: true },
    { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
  ],
  beforeMergeGuard: (state, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr || pr.headBranch !== 'feat/payment-api') return { allowed: true };
    const headHash = state.remote.branches[pr.headBranch];
    const configContent = headHash ? state.remote.commits[headHash]?.tree['config.ts'] ?? '' : '';
    if (configContent.includes('sk_live_')) {
      return {
        allowed: false,
        reason:
          '⚠️ セキュリティブロック！このPRの config.ts に本番用の秘密鍵（sk_live_...）が直書きされたままです。Files changed を確認し、「Request changes」で修正を依頼してください。',
      };
    }
    return { allowed: true };
  },
  onPrReviewed: (state, runtime, prNumber, reviewState) => {
    if (reviewState !== 'changes_requested') return null;
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return null;

    if (pr.headBranch === 'fix/button-style') {
      const reply = addPullRequestReview(state, prNumber, {
        author: 'dev-hanako',
        authorRole: '開発者Bot',
        body: 'ご確認ありがとうございます！こちらは安全な CSS のみの修正ですので、そのまま `Merge pull request` でマージしてください！',
      });
      if (!reply.ok) return null;
      return {
        state: reply.state,
        runtime,
        notifications: [{ title: 'dev-hanako からの返信', body: 'PR #1 は安全なCSS修正です。マージしましょう。', tone: 'info' }],
        focusPrNumber: prNumber,
      };
    }

    if (pr.headBranch === 'feat/payment-api' && !runtime.botFixedPr) {
      const fixed = commitDirectlyToRemote(state, {
        branch: 'feat/payment-api',
        author: 'dev-taro',
        authorRole: '開発者Bot',
        message: 'fix: 秘密鍵の直書きを削除し環境変数参照に変更',
        patchFiles: {
          'config.ts':
            'export const SHOP_NAME = "GitRole Store";\nexport const CURRENCY = "JPY";\n\n// 決済API接続設定（秘密鍵は環境変数から安全に読み込む）\nexport const PAYMENT_API_URL = "https://api.example-shop.jp/v1/payments";\nexport const PAYMENT_API_KEY = import.meta.env.VITE_PAYMENT_API_KEY ?? "";\n',
        },
        prFollowUpComment:
          '鋭いご指摘ありがとうございます！直書きを削除し、環境変数 `VITE_PAYMENT_API_KEY` を参照する修正コミットを再Pushしました！`Files changed` を再確認のうえマージをお願いします。',
      });
      return {
        state: fixed.state,
        runtime: { ...runtime, botFixedPr: true },
        notifications: [
          {
            title: 'dev-taro が修正コミットを再Pushしました！',
            body: 'PR #2 の秘密鍵が環境変数へ修正されました。再確認してマージしましょう。',
            tone: 'success',
          },
        ],
        terminalLines: [
          { text: '🤖 [dev-taro] PR #2 へ修正コミットをPushしました: 秘密鍵削除 → 環境変数参照', tone: 'success' },
        ],
        focusPrNumber: prNumber,
      };
    }
    return null;
  },
  evaluate: (state) => {
    const cssPr = state.remote.pullRequests.find((p) => p.headBranch === 'fix/button-style');
    const secPr = state.remote.pullRequests.find((p) => p.headBranch === 'feat/payment-api');
    const remoteMainHash = state.remote.branches['main'];
    const mainConfig = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree['config.ts'] ?? '' : '';
    const isSafeConfig = !mainConfig.includes('sk_live_') && mainConfig.includes('VITE_PAYMENT_API_KEY');

    const items: StageCheckItem[] = [
      { id: 'merge-css', label: 'PR #1（安全なCSS修正）を確認してマージする', done: cssPr?.status === 'merged' },
      { id: 'reject-secret', label: 'PR #2（秘密鍵直書き）を見抜き Request changes する', done: Boolean(secPr?.everRequestedChanges) },
      { id: 'merge-fixed', label: '修正コミットを再確認し、PR #2 を安全にマージする', done: Boolean(secPr?.everRequestedChanges && secPr?.status === 'merged' && isSafeConfig) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_4_3: StageDefinition = {
  id: '4-3',
  code: '4-3',
  worldId: 4,
  stepInWorld: 3,
  number: 15,
  difficulty: 2,
  title: 'XSS脆弱性の検閲と安全なDOM描画',
  subtitle: 'innerHTML への生入力流し込み（XSS）を Files changed で見抜いて差し戻そう',
  role: 'maintainer',
  xpReward: 230,
  repoName: 'comment-board',
  defaultTab: 'pulls',
  commandsLearned: ['XSS検閲', 'Request changes', '安全なDOM描画'],
  story:
    'コメント投稿アプリに2件のPRが届きました！PR #1 はアクセシビリティ改善の安全な変更です。しかし PR #2 のユーザーコメント描画処理に、スクリプト実行を許してしまう **XSS（クロスサイトスクリプティング）脆弱性**（`innerHTML` にユーザー入力をそのまま代入！）が潜んでいます。差分を見抜いて `Request changes` し、安全な `textContent` への修正を確認してからマージしましょう！',
  clearSummary:
    '秘密鍵だけでなく、`innerHTML` による XSS 脆弱性のようなフロントエンドのセキュリティリスクをレビューで見抜く力を養いました！',
  hints: [
    'ステップ1: PR #1（ARIAラベル追加）の `Files changed` を確認し、安全なので「Merge pull request」でマージします。',
    'ステップ2: PR #2（コメント描画）の `Files changed` を確認すると `el.innerHTML = userComment;` と危険な実装になっています。「Request changes」で `textContent` を使うよう依頼しましょう。',
    'ステップ3: `dev-yuka` Bot が `el.textContent = userComment;` へ修正コミットを再Pushします。確認してマージすればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'comment-board',
      initialMessage: 'chore: コメント掲示板の初期構成',
      files: {
        'button.html': '<button class="send-btn">送信</button>\n',
        'renderComment.ts':
          'export function renderComment(el: HTMLElement, userComment: string): void {\n  el.textContent = "";\n}\n',
      },
    });
    repo = commitDirectlyToRemote(repo, {
      branch: 'a11y/send-button',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'a11y: 送信ボタンに aria-label を追加',
      patchFiles: {
        'button.html': '<button class="send-btn" aria-label="コメントを送信">送信</button>\n',
      },
    }).state;
    const pr1 = createPullRequest(repo, {
      title: 'a11y: 送信ボタンに aria-label を追加',
      description: 'スクリーンリーダー向けに aria-label 属性を追加しました。',
      baseBranch: 'main',
      headBranch: 'a11y/send-button',
      author: 'dev-hanako',
    });
    if (pr1.ok) repo = pr1.state;

    repo = commitDirectlyToRemote(repo, {
      branch: 'feat/render-comment',
      fromBranch: 'main',
      author: 'dev-yuka',
      message: 'feat: ユーザーコメントの画面描画を実装',
      patchFiles: {
        'renderComment.ts':
          'export function renderComment(el: HTMLElement, userComment: string): void {\n  // ユーザーが入力した文字列をそのままHTMLとして描画\n  el.innerHTML = `<p>${userComment}</p>`;\n}\n',
      },
    }).state;
    const pr2 = createPullRequest(repo, {
      title: 'feat: ユーザーコメントの画面描画を実装',
      description: 'renderComment 関数を実装しました。ご確認お願いします！',
      baseBranch: 'main',
      headBranch: 'feat/render-comment',
      author: 'dev-yuka',
    });
    if (pr2.ok) repo = pr2.state;

    return repo;
  },
  getQuickChips: () => [
    { label: 'git fetch', command: 'git fetch', executeImmediately: true },
    { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
  ],
  beforeMergeGuard: (state, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr || pr.headBranch !== 'feat/render-comment') return { allowed: true };
    const headHash = state.remote.branches[pr.headBranch];
    const code = headHash ? state.remote.commits[headHash]?.tree['renderComment.ts'] ?? '' : '';
    if (code.includes('innerHTML')) {
      return {
        allowed: false,
        reason:
          '⚠️ XSS脆弱性ブロック！`el.innerHTML` にユーザー入力をそのまま代入すると悪意ある `<script>` が実行されます。`Files changed` を確認し、「Request changes」で `textContent` を使うよう指摘してください。',
      };
    }
    return { allowed: true };
  },
  onPrReviewed: (state, runtime, prNumber, reviewState) => {
    if (reviewState !== 'changes_requested') return null;
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr || pr.headBranch !== 'feat/render-comment' || runtime.botFixedPr) return null;

    const fixed = commitDirectlyToRemote(state, {
      branch: 'feat/render-comment',
      author: 'dev-yuka',
      authorRole: '開発者Bot',
      message: 'fix: XSS対策として innerHTML を安全な textContent へ変更',
      patchFiles: {
        'renderComment.ts':
          'export function renderComment(el: HTMLElement, userComment: string): void {\n  // XSSを防ぐため innerHTML ではなく textContent で安全に描画する\n  const p = document.createElement("p");\n  p.textContent = userComment;\n  el.replaceChildren(p);\n}\n',
      },
      prFollowUpComment:
        'ご指摘ありがとうございます！`innerHTML` を廃止し、`document.createElement("p")` + `textContent` で安全に描画するよう修正コミットを再Pushしました！再確認のうえマージをお願いします。',
    });

    return {
      state: fixed.state,
      runtime: { ...runtime, botFixedPr: true },
      notifications: [
        {
          title: 'dev-yuka がXSS対策コミットを再Pushしました！',
          body: 'PR #2 が安全な textContent 描画へ修正されました。再確認してマージしましょう。',
          tone: 'success',
        },
      ],
      terminalLines: [
        { text: '🤖 [dev-yuka] PR #2 へ修正コミットをPushしました: innerHTML → textContent', tone: 'success' },
      ],
      focusPrNumber: prNumber,
    };
  },
  evaluate: (state) => {
    const pr1 = state.remote.pullRequests.find((p) => p.headBranch === 'a11y/send-button');
    const pr2 = state.remote.pullRequests.find((p) => p.headBranch === 'feat/render-comment');
    const remoteMainHash = state.remote.branches['main'];
    const mainCode = remoteMainHash
      ? state.remote.commits[remoteMainHash]?.tree['renderComment.ts'] ?? ''
      : '';
    const isSafe = !mainCode.includes('innerHTML') && mainCode.includes('textContent');

    const items: StageCheckItem[] = [
      { id: 'pr1', label: 'PR #1（アクセシビリティ改善）をマージする', done: pr1?.status === 'merged' },
      { id: 'reject-xss', label: 'PR #2 の innerHTML（XSS脆弱性）を見抜き Request changes する', done: Boolean(pr2?.everRequestedChanges) },
      { id: 'merge-safe', label: 'textContent への修正を確認し、PR #2 を安全にマージする', done: Boolean(pr2?.everRequestedChanges && pr2?.status === 'merged' && isSafe) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

const STAGE_4_4: StageDefinition = {
  id: '4-4',
  code: '4-4',
  worldId: 4,
  stepInWorld: 4,
  number: 16,
  difficulty: 3,
  isBoss: true,
  title: '3件のPRトリアージ（バグ修正＆危険PRクローズ）',
  subtitle: '安全PRのマージ・バグPRの差し戻し・破壊的PRのクローズを的確に捌き切れ！',
  role: 'maintainer',
  xpReward: 270,
  repoName: 'commerce-engine',
  defaultTab: 'pulls',
  commandsLearned: ['Files changed精査', 'Request changes', 'Close pull request'],
  story:
    'World 4 ボス戦！同時に3件のPRが届きました。それぞれ見極めて適切に処置してください：\n① 安全なPRはそのままマージ\n② ロジックバグ（割引の計算ミス！）があるPRは `Request changes` → Bot修正後にマージ\n③ 重要な `core.ts` を誤削除している不要PRは `Close pull request` で却下！',
  clearSummary:
    '安全承認・バグ差し戻し・破壊的PRのクローズという管理者の3大トリアージ判断を完遂し、World 4 を完全制覇しました！',
  hints: [
    'ステップ1: PR #1（ヘッダー調整）の `Files changed` を確認し、安全なのでそのまま「Merge pull request」。',
    'ステップ2: PR #2（割引計算）の `Files changed` を見ると `price + discount` と加算バグがあります。「Request changes」すると `dev-mika` が即座に `price - discount` へ修正Pushするので、確認してマージしましょう。',
    'ステップ3: PR #3（一時ファイル整理）は本番用の `core.ts` を誤って丸ごと削除しています！「Close pull request」で安全にクローズすればクリアです！',
  ],
  createInitialState: () => {
    let repo = createInitialRepo({
      repoName: 'commerce-engine',
      initialMessage: 'chore: コマースエンジン初期構成',
      files: {
        'header.css': '.site-header {\n  height: 56px;\n  background: #010409;\n}\n',
        'pricing.ts':
          'export function applyDiscount(price: number, discount: number): number {\n  return price;\n}\n',
        'core.ts':
          '// 本番決済・在庫管理の重要コアモジュール（絶対に削除しないこと！）\nexport function bootCommerceEngine(): string {\n  return "ENGINE_READY";\n}\n',
      },
    });

    repo = commitDirectlyToRemote(repo, {
      branch: 'feat/dark-header',
      fromBranch: 'main',
      author: 'dev-hanako',
      message: 'style: ヘッダーに下線ボーダーを追加',
      patchFiles: {
        'header.css':
          '.site-header {\n  height: 56px;\n  background: #010409;\n  border-bottom: 1px solid #30363d;\n}\n',
      },
    }).state;
    const pr1 = createPullRequest(repo, {
      title: 'style: ヘッダーに下線ボーダーを追加',
      description: 'ダークテーマ時の境界視認性を上げるため1pxボーダーを追加しました。',
      baseBranch: 'main',
      headBranch: 'feat/dark-header',
      author: 'dev-hanako',
    });
    if (pr1.ok) repo = pr1.state;

    repo = commitDirectlyToRemote(repo, {
      branch: 'fix/discount-calc',
      fromBranch: 'main',
      author: 'dev-mika',
      message: 'feat: クーポン割引計算を実装',
      patchFiles: {
        'pricing.ts':
          'export function applyDiscount(price: number, discount: number): number {\n  // クーポン割引を適用\n  return price + discount;\n}\n',
      },
    }).state;
    const pr2 = createPullRequest(repo, {
      title: 'feat: クーポン割引計算を実装',
      description: 'applyDiscount で割引額を反映するように実装しました。レビューお願いします！',
      baseBranch: 'main',
      headBranch: 'fix/discount-calc',
      author: 'dev-mika',
    });
    if (pr2.ok) repo = pr2.state;

    repo = commitDirectlyToRemote(repo, {
      branch: 'chore/cleanup-old-files',
      fromBranch: 'main',
      author: 'dev-sato',
      message: 'chore: 不要そうなファイルを整理',
      patchFiles: {},
      deleteFiles: ['core.ts'],
    }).state;
    const pr3 = createPullRequest(repo, {
      title: 'chore: 古い不要ファイルを整理',
      description: '使われていなさそうなファイルを削除しました。確認お願いします。',
      baseBranch: 'main',
      headBranch: 'chore/cleanup-old-files',
      author: 'dev-sato',
    });
    if (pr3.ok) repo = pr3.state;

    return repo;
  },
  getQuickChips: () => [
    { label: 'git fetch', command: 'git fetch', executeImmediately: true },
    { label: 'git log --oneline --all', command: 'git log --oneline --all', executeImmediately: true },
  ],
  beforeMergeGuard: (state, prNumber) => {
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return { allowed: true };
    const headHash = state.remote.branches[pr.headBranch];
    const headTree = headHash ? state.remote.commits[headHash]?.tree ?? {} : {};

    if (pr.headBranch === 'fix/discount-calc' && (headTree['pricing.ts'] ?? '').includes('price + discount')) {
      return {
        allowed: false,
        reason:
          '⚠️ ロジックバグを検出！pricing.ts で割引額が引き算ではなく足し算（price + discount）になっています！Files changed を確認し、「Request changes」で修正を依頼してください。',
      };
    }
    if (pr.headBranch === 'chore/cleanup-old-files' && headTree['core.ts'] === undefined) {
      return {
        allowed: false,
        reason:
          '⚠️ 重大事故ブロック！本番必須モジュール core.ts が丸ごと削除されています！この不要PRはマージせず「Close pull request」でクローズしてください。',
      };
    }
    return { allowed: true };
  },
  onPrReviewed: (state, runtime, prNumber, reviewState) => {
    if (reviewState !== 'changes_requested') return null;
    const pr = state.remote.pullRequests.find((p) => p.number === prNumber);
    if (!pr) return null;

    if (pr.headBranch === 'fix/discount-calc' && !runtime.botFixedPr) {
      const fixed = commitDirectlyToRemote(state, {
        branch: 'fix/discount-calc',
        author: 'dev-mika',
        authorRole: '開発者Bot',
        message: 'fix: 割引計算を price - discount（下限0）に修正',
        patchFiles: {
          'pricing.ts':
            'export function applyDiscount(price: number, discount: number): number {\n  // クーポン割引を正しく減算（0円未満にならないよう保護）\n  return Math.max(0, price - discount);\n}\n',
        },
        prFollowUpComment:
          '危ないところでした…ご指摘ありがとうございます！`Math.max(0, price - discount)` へ修正コミットを再Pushしました。再確認してマージをお願いします！',
      });
      return {
        state: fixed.state,
        runtime: { ...runtime, botFixedPr: true },
        notifications: [
          {
            title: 'dev-mika が計算バグを修正Pushしました！',
            body: 'PR #2 の pricing.ts が正しく修正されました。確認してマージしましょう。',
            tone: 'success',
          },
        ],
        terminalLines: [
          { text: '🤖 [dev-mika] PR #2 へ修正コミットをPushしました: Math.max(0, price - discount)', tone: 'success' },
        ],
        focusPrNumber: prNumber,
      };
    }

    if (pr.headBranch === 'chore/cleanup-old-files') {
      const reply = addPullRequestReview(state, prNumber, {
        author: 'dev-sato',
        authorRole: '開発者Bot',
        body: '申し訳ありません！誤って古い実験ブランチから重要な `core.ts` を消したPRを出してしまいました。このPRは不要なので **`Close pull request`** ボタンでクローズしてください！',
      });
      if (!reply.ok) return null;
      return {
        state: reply.state,
        runtime,
        notifications: [
          {
            title: 'dev-sato からの返信',
            body: 'PR #3 は不要な誤爆PRでした。「Close pull request」でクローズしましょう。',
            tone: 'warning',
          },
        ],
        focusPrNumber: prNumber,
      };
    }

    return null;
  },
  evaluate: (state) => {
    const pr1 = state.remote.pullRequests.find((p) => p.headBranch === 'feat/dark-header');
    const pr2 = state.remote.pullRequests.find((p) => p.headBranch === 'fix/discount-calc');
    const pr3 = state.remote.pullRequests.find((p) => p.headBranch === 'chore/cleanup-old-files');
    const remoteMainHash = state.remote.branches['main'];
    const mainTree = remoteMainHash ? state.remote.commits[remoteMainHash]?.tree ?? {} : {};
    const calcFixed = (mainTree['pricing.ts'] ?? '').includes('price - discount');
    const coreSafe = mainTree['core.ts'] !== undefined;

    const items: StageCheckItem[] = [
      { id: 'pr1', label: 'PR #1（安全なヘッダー調整）をマージする', done: pr1?.status === 'merged' },
      { id: 'pr2', label: 'PR #2（割引計算バグ）を差し戻し→修正確認後にマージする', done: Boolean(pr2?.everRequestedChanges && pr2?.status === 'merged' && calcFixed) },
      { id: 'pr3', label: 'PR #3（core.ts 誤削除）を Close pull request で却下する', done: Boolean(pr3?.status === 'closed' && coreSafe) },
    ];
    return { items, isCleared: items.every((i) => i.done) };
  },
};

export const WORLD_4_STAGES: StageDefinition[] = [
  STAGE_4_1,
  STAGE_4_2,
  STAGE_4_3,
  STAGE_4_4,
];
