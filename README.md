# GitRole Quest

実際の Git 操作と **「開発者（PRを送る側）⇄ 管理者（PRをレビューして守る側）」** の役割切り替えを、ゲームのステージ攻略形式で学べるブラウザ完結型の静的 Web アプリです。

## 主な特徴

- **ブラウザ完結のインメモリ DAG Git エンジン**
  - コミット・親ポインタ（通常コミット / 2親マージコミット）・インデックス・ワーキングツリー・リモート（`origin`）・3-way マージとコンフリクト検出・Unified Diff を再現し、`localStorage` に自動保存します。
- **実際の GitHub に寄せたダークテーマ UI**
  - `Code`（ブランチ切替・ファイル一覧・行番号付きエディタ・保存）
  - `Pull requests`（一覧・`New pull request`・`Conversation` / 行番号付き Unified Diff の `Files changed`・`Request changes`・役割に応じた `Merge pull request` 権限制御）
  - `Commits`（`HEAD` / ローカルブランチ / `origin/*` がわかるリアルタイム SVG 履歴グラフ＋差分展開）
  - 右側（モバイルではタブ切替）に Git CLI 風の疑似ターミナルとクイック入力チップを配置
- **全 5 ステージのキャンペーン攻略**
  1. **Stage 1（個人）**: はじめてのコミット（`git add` / `git commit`）
  2. **Stage 2（個人）**: ブランチ作成とマージ（`git switch -c` / `git merge`）
  3. **Stage 3（開発者ロール）**: PR 送信とレビュー修正往復（管理者 Bot の差し戻し → `v1` 追加＆再 Push → 自動マージ）
  4. **Stage 4（管理者ロール）**: 届いた 2 件の PR レビュー（安全な CSS 修正のマージ、秘密鍵直書き PR を `Files changed` で見抜き `Request changes` → 開発者 Bot の修正 Push を再確認してマージ）
  5. **Stage 5（共同開発ロール）**: コンフリクト解消（別メンバー Bot の先行更新 → `git pull origin main` で衝突発生 → 解消＆コミット＆Push → PR マージ）
- **成長要素と自由練習**
  - クリアごとに XP・ランク（Lv.1〜Lv.6）・★評価（ヒント未使用で★★★）を記録し、`localStorage` に保存します。
  - キャンペーンマップ上部の **「全ステージ解放」トグル** で、任意のステージから自由に練習できます。

## ローカルでの起動方法

Node.js 22 以上を推奨します。

```bash
# 1. 依存パッケージをインストール
npm install

# 2. 開発サーバーを起動
npm run dev
```

### テスト・ビルドコマンド

```bash
# ユニットテスト実行（Vitest）
npm test

# 型チェック
npm run typecheck

# Lint チェック
npm run lint

# 本番ビルド（dist/ へ出力）
npm run build
```

## GitHub Pages での公開手順

本リポジトリには自動デプロイ用のワークフロー（`.github/workflows/deploy.yml`）と `vite.config.ts` の `base` パス自動解決が含まれています。

1. GitHub のリポジトリページで **Settings → Pages** を開く
2. **Build and deployment → Source** を **GitHub Actions** に変更する
3. `main` ブランチへ `git push` する（または Actions タブから **GitHub Pages デプロイ** を手動実行する）
4. ワークフロー完了後、`https://<ユーザー名>.github.io/<リポジトリ名>/` でそのまま公開されます

> **補足**: 独自ドメインや別のサブパスでホスティングする場合は、ビルド時に環境変数 `VITE_BASE_PATH`（例: `VITE_BASE_PATH=/ npm run build`）を指定してください。
