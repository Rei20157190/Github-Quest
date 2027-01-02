import { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Code2,
  GitBranch,
  GitPullRequest,
  History,
  Search,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react';

interface GuideCommand {
  command: string;
  summary: string;
  example: string;
  tip?: string;
  keywords?: string[];
}

interface GuideCategory {
  id: string;
  label: string;
  entries: GuideCommand[];
}

const GUIDE_CATEGORIES: GuideCategory[] = [
  {
    id: 'basics',
    label: '基本・ファイル',
    entries: [
      {
        command: 'git status',
        summary: '現在のブランチ・変更ファイル・ステージ状況・無視ファイル・コンフリクトを確認します。',
        example: 'git status',
        tip: '迷ったらまず git status！すべての操作の起点です。',
        keywords: ['状態', '確認', 'チェック'],
      },
      {
        command: 'git add <ファイル | .>',
        summary: '変更をステージングエリアへ載せます。.gitignore 対象は自動で除外されます。',
        example: 'git add README.md',
        keywords: ['ステージ', '追加', '登録'],
      },
      {
        command: 'git commit -m "メッセージ" / -am "メッセージ"',
        summary: 'ステージ済みの変更を記録します。-am を付けると追跡済みファイルの add + commit を一括実行します。',
        example: 'git commit -m "feat: ログイン機能を追加"',
        tip: '「1コミット＝1目的」に分けるとレビューや巻き戻しが楽になります。',
        keywords: ['記録', '保存', '履歴'],
      },
      {
        command: 'git mv <元> <先> / git rm [--cached] <ファイル>',
        summary: 'ファイルの移動・リネーム（mv）や削除（rm）をステージング付きで行います。--cached なら作業ファイルは残して追跡だけ外せます。',
        example: 'git rm --cached debug.log',
        keywords: ['移動', '改名', 'リネーム', '削除', '消す', '追跡解除'],
      },
      {
        command: 'git clean -n / git clean -f [-x]',
        summary: '作業ツリー内の未追跡（Untracked）ファイルを掃除します。必ず先に -n（ドライラン）で削除対象を確認してから -f で実行します。',
        example: 'git clean -n && git clean -f',
        tip: '-x を付けると .gitignore 対象のファイルも削除します。誤削除防止に -n 確認が鉄則です。',
        keywords: ['掃除', 'ゴミ', '削除', '未追跡', 'ドライラン', 'クリーン'],
      },
      {
        command: '.gitignore',
        summary: 'ログファイル（*.log）や秘密環境変数（.env）などをGitの追跡対象から自動除外するルールファイルです。',
        example: '*.log / .env / dist/',
        tip: 'すでに追跡済みのファイルは git rm --cached で一度追跡を外してから .gitignore を効かせます。',
        keywords: ['無視', '除外', 'ログ', '秘密', '環境変数'],
      },
    ],
  },
  {
    id: 'branch',
    label: 'ブランチ・統合',
    entries: [
      {
        command: 'git switch -c <ブランチ名> / - / --detach <参照>',
        summary: 'ブランチの作成＆切替（-c）、直前ブランチへの往復（-）、特定コミットやタグへの detached HEAD 移動（--detach）を行います。',
        example: 'git switch -c feature/greeting / git switch -',
        keywords: ['ブランチ作成', '切り替え', 'checkout', '直前', '往復', 'detach'],
      },
      {
        command: 'git branch [-a | -m <新名> | -d / -D <ブランチ名>]',
        summary: 'ブランチ一覧表示、名前変更（-m）、マージ済み削除（-d）、未マージ強制削除（-D）を行います。',
        example: 'git branch -m feature/login && git branch -D spike/old',
        tip: '安全のため通常は -d を使い、実験ブランチを破棄するときだけ -D を使います。',
        keywords: ['削除', '一覧', '片付け', '消す', '改名', 'リネーム', '強制削除'],
      },
      {
        command: 'git merge [--squash | --no-ff | --abort] <ブランチ>',
        summary: '指定ブランチを統合します。--squash で複数コミットを1件分へ圧縮、--no-ff で明示的マージコミットを作成、--abort で競合を中止します。',
        example: 'git merge --squash feature/wip',
        tip: '--squash 後は変更がステージされた状態で止まるため、git commit で仕上げます。',
        keywords: ['統合', '合流', '圧縮', 'まとめる', '戻す', '中止', 'キャンセル', '競合', 'コンフリクト'],
      },
      {
        command: 'git rebase <ベースブランチ>',
        summary: '自分のブランチのコミット群を最新ベースの先端へ直線状に付け替えます（履歴を綺麗に保つ上級技）。',
        example: 'git rebase main',
        tip: 'すでに共有・公開した main ブランチには使わず、自分の作業ブランチ整理に使います。',
        keywords: ['付け替え', '一直線', '整理', '履歴整理'],
      },
      {
        command: 'git cherry-pick <コミットハッシュ>',
        summary: '別ブランチの特定の1コミットだけを現在のブランチへピンポイントで取り込みます。',
        example: 'git cherry-pick a1b2c3d',
        keywords: ['移植', 'バックポート', 'ピンポイント', '取り込む'],
      },
    ],
  },
  {
    id: 'undo',
    label: '取消・修復・救出',
    entries: [
      {
        command: 'git commit --amend -m "新しいメッセージ"',
        summary: '直前のコミットのメッセージ誤字やステージ忘れを修正して作り直します。',
        example: 'git commit --amend -m "feat: タイトル修正"',
        keywords: ['修正', '誤字', 'やり直し', '書き換え', '上書き'],
      },
      {
        command: 'git restore [--staged] [--source=<参照>] <ファイル>',
        summary: '未ステージの変更取消、ステージ解除（--staged）、過去コミットやタグからの誤削除ファイル救出（--source=HEAD~1）を行います。',
        example: 'git restore --source=HEAD~1 src/billing.ts',
        tip: 'コミット済みで誤削除したファイルは git restore --source=HEAD~1 <パス> でいつでも復旧可能です！',
        keywords: ['戻す', '元に戻す', '取り消し', '誤削除', '復旧', '救出', '復元', 'undo'],
      },
      {
        command: 'git switch -c <新ブランチ> <コミットSHA>',
        summary: '誤って git branch -D で削除したブランチを、git reflog に残る SHA から新しいブランチとして復活させます。',
        example: 'git switch -c rescue/payment a1b2c3d',
        keywords: ['ブランチ復活', '救出', '誤削除', 'reflog', '復旧'],
      },
      {
        command: 'git reset --soft / --mixed / --hard <参照>',
        summary: 'HEADを指定コミット（例: HEAD~1）へ戻します。--soft は変更をステージに残し、--hard は作業ファイルごと巻き戻します。',
        example: 'git reset --soft HEAD~1',
        tip: '誤って --hard しても git reflog に元のハッシュが残っていれば救出可能です！',
        keywords: ['戻す', '巻き戻す', 'やり直し', '取り消し', '元に戻す', 'undo'],
      },
      {
        command: 'git revert <コミット>',
        summary: '過去のコミットを打ち消す「新しいコミット」を作ります。Push済みブランチでも安全に元へ戻せます。',
        example: 'git revert HEAD',
        keywords: ['戻す', '打ち消し', 'ロールバック', '障害復旧', '取り消し', 'undo'],
      },
      {
        command: 'git reflog',
        summary: 'HEADが過去に移動した全履歴（HEAD@{0}, HEAD@{1}...）を表示します。reset で消したコミットの救出・復元に使います。',
        example: 'git reflog',
        keywords: ['救出', '復元', '戻す', '消えた', '復活', 'レスキュー'],
      },
      {
        command: 'git stash / git stash list / git stash pop',
        summary: 'コミット前の作業途中ファイルを一時退避（stash）し、別作業後に元へ戻す・復元（pop）します。',
        example: 'git stash pop',
        keywords: ['退避', '一時保存', '復元', '戻す'],
      },
    ],
  },
  {
    id: 'inspect',
    label: '調査・差分',
    entries: [
      {
        command: 'git bisect start / bad / good <参照> / reset',
        summary: '正常（good）と異常（bad）の境界を二分探索し、バグが最初に混入した原因コミットを最速 O(log N) で特定します。',
        example: 'git bisect start HEAD v1.0.0 → good/bad → git bisect reset',
        tip: '原因コミット特定後は必ず git bisect reset で元のブランチへ戻りましょう。',
        keywords: ['二分探索', 'バグ探し', '原因特定', 'デバッグ', '障害調査', '探索'],
      },
      {
        command: 'git grep [-i] "<パターン>"',
        summary: 'リポジトリ内の追跡ファイル全体を高速に横断検索し、一致したファイル名と行番号を表示します（-i で大文字小文字を無視）。',
        example: 'git grep "legacyApi" / git grep -i "token"',
        keywords: ['横断検索', '検索', '探す', '文字列', '一括調査'],
      },
      {
        command: 'git diff [--staged | --stat | refA refB]',
        summary: '未ステージ差分・ステージ済み差分・変更統計（--stat）・任意の2コミット間の差分を確認します。',
        example: 'git diff --stat / git diff main feature/auth',
        keywords: ['比較', '変更確認', '差分', '統計'],
      },
      {
        command: 'git log [--oneline] [--graph] [--all] [--stat] [--grep=語] [--author=名]',
        summary: 'コミット履歴を表示します。--grep や --author で特定メッセージや作成者だけに絞り込めます。',
        example: 'git log --oneline --grep="fix" --author="bot"',
        keywords: ['履歴', 'グラフ', '一覧', '検索', '絞り込み'],
      },
      {
        command: 'git show <コミット | タグ>',
        summary: '指定コミットのメッセージ・作成者・変更差分（Unified Diff）を詳細表示します。',
        example: 'git show HEAD',
        keywords: ['詳細', '中身', '調査'],
      },
      {
        command: 'git blame <ファイル名>',
        summary: 'ファイルの「各行を誰が・どのコミットで最後に変更したか」を1行ずつ調査します。',
        example: 'git blame src/tax.ts',
        tip: 'バグ混入の原因箇所や担当者を特定する現場必須の調査コマンドです。',
        keywords: ['犯人探し', '原因調査', 'バグ', '作成者'],
      },
    ],
  },
  {
    id: 'remote',
    label: 'リモート・タグ',
    entries: [
      {
        command: 'git push -u origin <ブランチ> [--force-with-lease]',
        summary: 'ローカルブランチをリモート（origin）へ送信します。rebase後の更新には他人のPushを上書きしない --force-with-lease が安全です。',
        example: 'git push --force-with-lease origin feature/ui',
        tip: '素の --force は他者の最新コミットを消す恐れがあるため、現場では --force-with-lease を推奨します。',
        keywords: ['送信', 'アップロード', '公開', '強制', '強制Push', '安全Push', 'リース'],
      },
      {
        command: 'git push origin --delete <ブランチ名>',
        summary: 'マージが終わって不要になったリモートブランチを origin から削除してクリーンに保ちます。',
        example: 'git push origin --delete feature/dark-button',
        keywords: ['リモート削除', 'ブランチ削除', '片付け', '消す'],
      },
      {
        command: 'git fetch [origin]',
        summary: 'リモートの最新コミット情報だけをローカルへ取得します（作業ファイルは変更しない）。',
        example: 'git fetch origin',
        keywords: ['取得', '同期', '確認'],
      },
      {
        command: 'git pull [--rebase] origin <ブランチ名>',
        summary: 'リモートの最新変更を取得して現在ブランチへ統合します。--rebase を付けると不要なマージコミットを作らず直線履歴を保てます。',
        example: 'git pull --rebase origin main',
        keywords: ['同期', '取り込む', '最新化', 'コンフリクト', '競合', '一直線', 'リベース'],
      },
      {
        command: 'git tag <タグ名> / git push origin <タグ名>',
        summary: 'リリースバージョンの目印（タグ）を付与し、リモートへ公開します。--tags で全タグ一括Pushも可能です。',
        example: 'git tag v4.0.0 && git push origin v4.0.0',
        keywords: ['リリース', '出荷', 'バージョン', '公開'],
      },
    ],
  },
  {
    id: 'review',
    label: 'PR・役割の心得',
    entries: [
      {
        command: 'Issues・トリアージ・Closes #N 連携',
        summary: '作業前に Issue を確認・アサインし、重複には duplicate、情報不足には needs-repro を付けます。PR 本文に Closes #1 と書くとマージ時に自動クローズされます。',
        example: 'Closes #1 / Fixes #1 / Resolves #1',
        tip: '障害発生時はまず incident ラベルで Issue を起票し、復旧のタイムラインを残しましょう。',
        keywords: ['Issue', 'イシュー', 'トリアージ', '重複', '自動クローズ', 'Closes', '障害'],
      },
      {
        command: '開発者ロール（PRを送る側）',
        summary: 'main への直接マージ権限はありません。作業ブランチを Push して PR を作り、差し戻しがあれば同じブランチに追加コミット＆再 Push します。',
        example: '編集 → add → commit → push → PR作成 → 指摘修正 → 再push',
        keywords: ['開発者', '権限', '差し戻し'],
      },
      {
        command: '管理者ロール（レビューで守る側）',
        summary: '必ず Files changed タブ（Unified / Split 左右比較対応）で行番号付き差分を確認し、秘密鍵・SQLi・XSS・計算バグ・重要ファイル削除を見抜きます。',
        example: '安全なら Merge/Squash / 修正可能なら Request changes / 不要なら Close PR',
        tip: 'マージ方式は通常の Merge commit と 1コミットへまとめる Squash and merge を選べます。',
        keywords: ['管理者', 'レビュー', '秘密鍵', 'セキュリティ', 'SQL', 'XSS', 'Squash', '左右比較'],
      },
      {
        command: 'コンフリクト解消手順',
        summary: '<<<<<<< HEAD / ======= / >>>>>>> origin/main をエディタ（またはクイック解消ボタン）で解消し、保存→add→commit で完了します。',
        example: 'git pull origin main → エディタで解消＆保存 → git add → git commit',
        keywords: ['競合', '衝突', 'マーカー', '解消'],
      },
    ],
  },
];

interface CommandGuideModalProps {
  onClose: () => void;
}

/** いつでも無料で開ける日本語Gitコマンド図鑑モーダル（リアルタイム検索・Esc終了対応・ヒント使用回数にはカウントされない） */
export function CommandGuideModal({ onClose }: CommandGuideModalProps) {
  const [activeCategory, setActiveCategory] = useState<string>('basics');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const trimmedQuery = query.trim().toLowerCase();

  const visibleEntries = useMemo(() => {
    if (!trimmedQuery) {
      const cat = GUIDE_CATEGORIES.find((c) => c.id === activeCategory) ?? GUIDE_CATEGORIES[0];
      return cat.entries.map((entry) => ({ ...entry, categoryLabel: cat.label }));
    }
    const hits: Array<GuideCommand & { categoryLabel: string }> = [];
    for (const cat of GUIDE_CATEGORIES) {
      for (const entry of cat.entries) {
        const haystack = `${entry.command} ${entry.summary} ${entry.example} ${entry.tip ?? ''} ${(entry.keywords ?? []).join(' ')} ${cat.label}`.toLowerCase();
        if (haystack.includes(trimmedQuery)) {
          hits.push({ ...entry, categoryLabel: cat.label });
        }
      }
    }
    return hits;
  }, [activeCategory, trimmedQuery]);

  const getTabIcon = (id: string) => {
    if (id === 'basics') return <Code2 className="h-3.5 w-3.5" />;
    if (id === 'branch') return <GitBranch className="h-3.5 w-3.5" />;
    if (id === 'undo') return <History className="h-3.5 w-3.5" />;
    if (id === 'inspect') return <BookOpen className="h-3.5 w-3.5" />;
    if (id === 'remote') return <Tag className="h-3.5 w-3.5" />;
    return <ShieldCheck className="h-3.5 w-3.5" />;
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="command-guide-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-[2px]"
    >
      <div className="flex max-h-[88vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#30363d] bg-[#161b22] shadow-2xl animate-modal-pop">
        {/* ヘッダー */}
        <div className="flex items-center justify-between gap-2 border-b border-[#30363d] bg-[#0d1117] px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            <GitPullRequest className="h-4 w-4 text-[#58a6ff]" />
            <h2 id="command-guide-title" className="text-sm font-bold text-[#e6edf3]">
              Git コマンド図鑑（リファレンス）
            </h2>
            <span className="rounded-full border border-[#3fb950]/40 bg-[#238636]/15 px-2 py-0.2 text-[10px] font-semibold text-[#56d364]">
              閲覧しても★評価は減りません
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="hidden sm:inline font-mono text-[10px] text-[#8b949e]">
              Esc で閉じる
            </span>
            <button
              type="button"
              onClick={onClose}
              aria-label="コマンド図鑑を閉じる"
              className="rounded-md p-1 text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* キーワード検索入力 */}
        <div className="border-b border-[#21262d] bg-[#161b22] px-4 py-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#8b949e]" />
            <input
              id="command-guide-search-input"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="キーワード検索（例: bisect, grep, force-with-lease, 戻す, 掃除, SQL）"
              className="w-full rounded-md border border-[#30363d] bg-[#0d1117] py-1.5 pl-8 pr-8 text-xs text-[#e6edf3] placeholder:text-[#6e7681] focus:border-[#58a6ff] focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="検索語をクリア"
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[#8b949e] hover:text-[#e6edf3]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* カテゴリタブ（検索未入力時のみ強調表示、折り返し対応でクリップなし） */}
        {!trimmedQuery && (
          <div className="flex flex-wrap items-center gap-1 border-b border-[#30363d] bg-[#161b22] px-3 py-1.5">
            {GUIDE_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setActiveCategory(cat.id)}
                className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  cat.id === activeCategory
                    ? 'border-[#58a6ff]/60 bg-[#1f6feb]/20 text-[#e6edf3]'
                    : 'border-transparent text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]'
                }`}
              >
                {getTabIcon(cat.id)}
                <span>{cat.label}</span>
              </button>
            ))}
          </div>
        )}

        {/* コマンド一覧 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {trimmedQuery && (
            <div className="text-[11px] text-[#8b949e]">
              「<strong className="text-[#e6edf3]">{query}</strong>」の検索結果:{' '}
              <strong className="text-[#58a6ff]">{visibleEntries.length}</strong> 件
            </div>
          )}

          {visibleEntries.length === 0 ? (
            <div className="rounded-lg border border-[#30363d] bg-[#0d1117] px-4 py-8 text-center text-xs text-[#8b949e]">
              一致するコマンドが見つかりませんでした。別のキーワードで検索してみてください。
            </div>
          ) : (
            visibleEntries.map((item) => (
              <div
                key={`${item.categoryLabel}-${item.command}`}
                className="rounded-lg border border-[#30363d] bg-[#0d1117] p-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <code className="font-mono text-xs font-bold text-[#79c0ff]">
                      {item.command}
                    </code>
                    {trimmedQuery && (
                      <span className="rounded border border-[#30363d] bg-[#161b22] px-1.5 py-0.2 text-[10px] text-[#8b949e]">
                        {item.categoryLabel}
                      </span>
                    )}
                  </div>
                  <span className="rounded border border-[#21262d] bg-[#161b22] px-2 py-0.5 font-mono text-[11px] text-[#3fb950]">
                    例: {item.example}
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-[#c9d1d9]">{item.summary}</p>
                {item.tip && <p className="text-[11px] text-[#e3b341]">💡 {item.tip}</p>}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
