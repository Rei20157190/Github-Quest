# GitRole Quest

実際の Git 操作と **「開発者（PRを送る側）⇄ 管理者（PRをレビューして守る側）」** の役割切り替えを、**全5ワールド・15サブステージ（`1-1`〜`5-3`）** のキャンペーン攻略形式で学べるブラウザ完結型の静的 Web アプリです。

🌐 **公開サイト**: https://rei20157190.github.io/Github-Quest/

## 主な特徴

- **ブラウザ完結のインメモリ DAG Git エンジン**
  - コミット・親ポインタ（通常コミット / 2親マージコミット）・インデックス・ワーキングツリー・リモート（`origin`）・3-way マージとコンフリクト検出・Unified Diff・`git stash`・`git tag`・`git cherry-pick`・PR の `Merge / Request changes / Close / Reopen` を再現し、`localStorage` に自動保存します。
- **実際の GitHub に寄せたダークテーマ UI**
  - `Code`（ブランチ切替・ファイル一覧・新規ファイル・Stash/タグ表示・行番号付きエディタ・保存）
  - `Pull requests`（`Open` / `Merged` / `Closed` フィルタ・`New pull request`・`Conversation` / 行番号付き Unified Diff の `Files changed`・`Request changes`・`Close pull request`・役割に応じた `Merge pull request` 権限制御）
  - `Commits`（`HEAD` / ローカルブランチ / `origin/*` / リリースタグがわかるリアルタイム SVG 履歴グラフ＋差分展開）
  - 右側（モバイルではタブ切替）に Git CLI 風の疑似ターミナルとクイック入力チップを配置
- **全 5 ワールド × 3 サブステージ（`1-1`〜`5-3`・計 15 ステージ）**
  - **World 1（個人・基礎）**: `1-1` 初コミット / `1-2` `git diff`＆`git restore` で不要変更取消 / `1-3` 新規ファイルと複数コミット整理
  - **World 2（個人・ブランチ）**: `2-1` Fast-Forward マージ / `2-2` 枝分かれ 3-way マージ / `2-3` 緊急ホットフィックスと `git branch -d`
  - **World 3（開発者ロール）**: `3-1` 初 Push＆PR 作成 / `3-2` レビュー差し戻し（`v1`追加）＆再 Push / `3-3` `git stash` 退避＋PR 修正対応
  - **World 4（管理者ロール）**: `4-1` 初 PR レビュー＆マージ / `4-2` 秘密鍵直書き流出を阻止 / `4-3` 3件 PR トリアージ（バグ差し戻し＆危険 PR クローズ）
  - **World 5（共同開発ロール）**: `5-1` Push 拒否（`fetch first`）と `git pull` 同期 / `5-2` マージコンフリクト解消＆PR マージ / `5-3` 競合解消から `git tag v2.0.0` 本番出荷まで
- **成長・コレクション・学習支援要素**
  - クリアごとに XP・ランク（Lv.1〜Lv.10）・★評価（ヒント未使用で★★★、最大45★）・実行コマンド数・**実績バッジ（全8種）** を記録し、`localStorage` に保存します。
  - ヘッダーからいつでも開ける **Git コマンド図鑑**（閲覧しても★評価は減りません）と、任意ステージから練習できる **「全ステージ解放」トグル** を搭載しています。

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

1. GitHub リポジトリの **Settings → Pages** を開く
2. **Build and deployment → Source** を **GitHub Actions** に設定する
3. `main` ブランチへ `git push` する（または Actions タブから手動実行する）
4. ワークフロー完了後、`https://<ユーザー名>.github.io/<リポジトリ名>/` で公開されます
