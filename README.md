# GitRole Quest

実際の Git 操作と **「開発者（PRを送る側）⇄ 管理者（PRをレビューして守る側）」** の役割切り替えを、**全11ワールド・44サブステージ（`1-1`〜`11-4`）** のキャンペーン攻略と **5種プリセット付きフリー演習サンドボックス** で体得できるブラウザ完結型の静的 Web アプリです。

🌐 **公開サイト**: https://rei20157190.github.io/Github-Quest/

## 主な特徴

- **ブラウザ完結の本格インメモリ DAG Git エンジン**
  - コミット・親ポインタ（通常 / 2親マージ / Squash）・インデックス・ワーキングツリー・リモート（`origin`）・3-way マージ＆複数ファイルコンフリクト検出・Unified / Split Diff・相対参照（`HEAD~N` / `HEAD^` / `HEAD@{N}`）・真の二分探索（`git bisect`）・**Issues 管理＆`Closes #N` 自動クローズ**・**過去コミットからのファイル復元**・**誤削除ブランチの SHA 指定復活**を再現し、`localStorage` に自動保存します。
  - **対応コマンド**: `git status` / `git add` / `git commit`（`-m`, `-am`, `--amend`） / `git diff`（`--staged`, `--stat`, `refA refB`） / `git restore`（`--staged`, `--source`） / `git mv` / `git rm`（`--cached`） / `git clean`（`-n`, `-f`, `-x`） / `.gitignore` / `git branch`（`-a`, `-m`, `-d`, `-D`） / `git switch`（`-c`, `<branch> <SHA>`, `-`, `--detach`） / `git checkout`（`<ref> -- <file>`） / `git merge`（`--squash`, `--no-ff`, `--abort`） / `git rebase` / `git cherry-pick` / `git stash`（`list`, `pop`, `apply`, `drop`） / `git reset`（`--soft`, `--mixed`, `--hard`） / `git revert` / `git reflog` / `git bisect`（`start`, `bad`, `good`, `status`, `reset`） / `git grep`（`-i`） / `git log`（`--oneline`, `--graph`, `--all`, `--stat`, `--grep`, `--author`） / `git show` / `git blame` / `git fetch` / `git pull`（`--rebase`） / `git push`（`-u`, `--force`, `--force-with-lease`, `--delete`, `--tags`） / `git tag`
- **実際の GitHub に寄せたダークテーマ UI（レスポンシブ＆軽量アニメーション対応）**
  - **`Code`**: ブランチ切替・ファイル一覧（`.gitignore` 無視中バッジ付き）・新規ファイル・Stash/タグ表示・行番号付きエディタ・**HEAD差分ビュー切替**・**コンフリクトワンクリック解消補助**・**`git bisect` ライブ操作バナー**
  - **`Issues`**: `Open` / `Closed` フィルタ・`New issue` 起票・ラベル管理（`bug` / `incident` / `security` / `enhancement` / `duplicate` / `needs-repro` / `documentation`）・担当アサイン（`you`）・定型文コメントチップ・Close / Reopen・PR マージ時の **`Closes #N` / `Fixes #N` / `Resolves #N` 自動クローズ連携**
  - **`Pull requests`**: `Open` / `Merged` / `Closed` フィルタ・`New pull request`（**Open Issue の `+ Closes #N` ワンクリック挿入ボタン付き**）・`Conversation` / **Unified ⇄ Split（左右比較）切替・一括折りたたみ対応**の `Files changed`・`Request changes`（定型文チップ付き）・`Close / Reopen pull request`・**`Create a merge commit` / `Squash and merge` 選択**・役割に応じた権限制御
  - **`Commits`**: `HEAD` / ローカルブランチ / `origin/*` / タグ / `bisect` 候補ハイライトがわかるリアルタイム SVG 履歴グラフ・**コミット検索フィルタ**・**1クリック SHA ＆ `show`/`cherry-pick`/`revert` ターミナル差し込み**・差分展開
  - **Git 疑似ターミナル**: PC 2カラム / モバイルタブ切替、履歴（↑↓）・全サブコマンド＋ブランチ/タグ/ファイル Tab 補完・状況連動クイック入力チップを搭載
- **丁寧な学習ガイド＆開発 Tips 付き `Loading...` 画面遷移**
  - **各ステージ開始時の解説モーダル（`StageBriefingModal`）**: 現場シナリオ・実務で重要な理由・攻略ポイントを確認してから挑戦できます（ミッションパネルからいつでも再表示可能、★減点なし）。
  - **スポットライト操作案内（`SpotlightTutorial`）**: 押すべきボタンや操作エリア以外を 4 枚の軽量スクリムで暗転し、タブやモバイル表示（GitHub画面 ⇄ ターミナル）も自動切替しながら 1 ステップずつ案内します。
  - **`Loading...` 画面遷移＆開発 Tips（`ScreenTransitionOverlay`）**: 画面遷移時に軽量 SVG ブランチアニメ＆`Loading...` とともに、GitHub 以外の設計・テスト・インシデント対応・セキュリティ・チーム連携まで網羅した **全25種の開発Tips** を表示します（タップで即スキップ可）。
  - すべてのアニメーションを GPU 合成プロパティ（`transform` / `opacity`）中心＋`prefers-reduced-motion` 対応で実装し、スマートフォンでも滑らかに動作します。
- **フリー演習サンドボックスモード（5種の演習プリセット搭載）**
  - **標準プレイグラウンド / コンフリクト演習用 / Bisect バグ探索用 / Rebase・Squash 整理用 / インシデント・Issue演習用** の5プリセットを1クリックで切替可能。
  - 4種類の役割（個人 / 開発者 / 管理者 / 共同開発）をリアルタイムに切り替えながら、**「`origin/main` を他メンバー更新」** や **「レビュー用PR（安全 / 秘密鍵混入 / XSS）を自動生成」** ボタンで好きなだけ実践演習ができます。
- **成長・検索・バックアップ・学習支援要素**
  - クリアごとに XP・ランク（**Lv.1〜Lv.25**）・★評価（ヒント未使用で★★★、最大 132★）・実行コマンド数・**実績バッジ（全24種）** を記録し、`localStorage` に保存します（旧版 v1〜v4 セーブデータからの自動マイグレーション＆**JSON バックアップ / 復元**対応）。
  - GitHub 風 2 カラムの **キャンペーンマップ**（11×4 学習マトリクス＋縦コミットグラフ型ステージレール）・**クイック再開カード**・**ステージ＆コマンドキーワード検索**・**ロール別／ワールド別絞り込み**・**全ステージ解放トグル**、および `?` キーでいつでも開けて `Esc` で閉じられる **リアルタイム検索対応 Git コマンド図鑑**（閲覧しても★評価は減りません）を搭載しています。

## 全11ワールド・44ステージ一覧（`1-1`〜`11-4`）

| World | テーマ・役割 | サブステージ |
| --- | --- | --- |
| **World 1** | Gitの基礎と履歴管理（個人） | `1-1` 初コミット / `1-2` `diff`＆`restore` 不要変更取消 / `1-3` `restore --staged` 誤ステージ解除 / `1-4` 新規ファイル＆2コミット整理 |
| **World 2** | ブランチ戦略と統合（個人） | `2-1` Fast-Forward マージ / `2-2` 枝分かれ 3-way マージ / `2-3` `git mv`＆`git rm` ファイル整理 / `2-4` ホットフィックス＆`branch -d` |
| **World 3** | 開発者ロール（PR送信・修正往復） | `3-1` 初Push＆PR作成 / `3-2` Bot差し戻し（`v1`追加）＆再Push / `3-3` `.gitignore`＆`git rm` ログ混入PR修正 / `3-4` `git stash` 退避＆PR緊急修正 |
| **World 4** | 管理者ロール（レビュー・保護） | `4-1` 初PRレビュー＆マージ / `4-2` 秘密鍵流出阻止（セキュリティ検閲） / `4-3` XSS脆弱性（`innerHTML`）検閲 / `4-4` 3件PRトリアージ（バグ差し戻し＆危険PRクローズ） |
| **World 5** | 共同開発ロール（同期・競合・出荷） | `5-1` Push拒否（`fetch first`）同期 / `5-2` 単一コンフリクト解消＆PRマージ / `5-3` 2ファイル同時コンフリクト鎮圧 / `5-4` 本番リリース＆`git tag v2.0.0` 出荷 |
| **World 6** | 履歴の修復と障害レスキュー（個人） | `6-1` `git commit --amend` 直前コミット修正 / `6-2` `git reset --soft HEAD~1` 再整理 / `6-3` `git revert HEAD` 本番障害の安全な打ち消し / `6-4` `git reflog` 消えたコミット救出 |
| **World 7** | 上級チーム戦略と総合試練（共同開発/開発者） | `7-1` `git cherry-pick` セキュリティ修正バックポート / `7-2` `git rebase main` 一直線整理 / `7-3` `git blame` 原因調査＆PR修正 / `7-4` 機密除外＋競合解消＋`v3.0.0` グランドフィナーレ |
| **World 8** | 高速バグ探索と履歴コントロール（個人/開発者） | `8-1` `branch -m` 改名＆`-d`/`-D` 削除 / `8-2` `pull --rebase`＆`--force-with-lease` 安全再Push / `8-3` `git clean -f`＆`merge --squash` 集約 / `8-4` **BOSS**: `git bisect` 二分探索バグ特定＆`revert` 復旧 |
| **World 9** | エンタープライズ・チーム運用マスター（管理者/共同開発） | `9-1` `git grep` 横断監査＆移行PR / `9-2` `Squash and merge`＆`push origin --delete` 掃除 / `9-3` SQLi脆弱性・本番`.env`混入・安全テストの複合検閲 / `9-4` `bisect`→競合解消→`Squash`→`v4.0.0` 出荷 |
| **World 10** | Issue駆動開発とチーム運用トラブル（開発者/管理者/共同開発） | `10-1` Issueアサイン＆`Closes #1`自動クローズ / `10-2` 3件Issueトリアージ（`bug`/`duplicate`/`needs-repro`） / `10-3` PR肥大化防止（最小差分PR） / `10-4` **BOSS**: 障害Issue起票→`grep`→競合解消→自動クローズ |
| **World 11** | インシデント対応と人為的ミス復旧（個人/共同開発） | `11-1` `restore`＆`restore --source=HEAD~1` 誤削除復旧 / `11-2` `main` 誤コミットの安全な退避 / `11-3` `reflog` 削除ブランチ復活＆`revert` 止血 / `11-4` **真の最終決戦**: P0障害起票→`bisect`→復元→`Closes #1` PR→`v5.0.0` 出荷 |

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
# ユニットテスト実行（Vitest: 全72テスト — 全44ステージ自動攻略＋Issues/復元/Tips/ガイド＋Gitエンジン網羅）
npm test

# 型チェック（TypeScript）
npm run typecheck

# Lint チェック（oxlint）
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
