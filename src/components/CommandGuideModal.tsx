import { useState } from 'react';
import { BookOpen, Code2, GitBranch, GitPullRequest, ShieldCheck, Tag, X } from 'lucide-react';

interface GuideCommand {
  command: string;
  summary: string;
  example: string;
  tip?: string;
}

interface GuideCategory {
  id: string;
  label: string;
  entries: GuideCommand[];
}

const GUIDE_CATEGORIES: GuideCategory[] = [
  {
    id: 'basics',
    label: '基本・履歴',
    entries: [
      {
        command: 'git status',
        summary: '現在のブランチ・変更ファイル・ステージ状況・コンフリクトを一目で確認します。',
        example: 'git status',
        tip: '迷ったらまず git status！すべての操作の起点です。',
      },
      {
        command: 'git diff [--staged]',
        summary: '未ステージの変更差分（--staged を付けるとステージ済みの差分）を確認します。',
        example: 'git diff',
        tip: 'コミット前に意図しないデバッグ行が混ざっていないか確認する癖をつけましょう。',
      },
      {
        command: 'git add <ファイル | .>',
        summary: '変更をステージングエリアへ載せます。特定のファイルだけ選んで追加もできます。',
        example: 'git add README.md',
      },
      {
        command: 'git commit -m "メッセージ"',
        summary: 'ステージ済みの変更を新しいコミットとしてリポジトリ履歴に記録します。',
        example: 'git commit -m "feat: ログイン機能を追加"',
        tip: '「1コミット＝1目的」に分けるとレビューや巻き戻しが楽になります。',
      },
      {
        command: 'git log [--oneline] [--graph] [--all]',
        summary: 'コミット履歴を一覧表示します。--graph --all で全ブランチの分岐が見えます。',
        example: 'git log --oneline --graph --all',
      },
    ],
  },
  {
    id: 'branch',
    label: 'ブランチ・統合',
    entries: [
      {
        command: 'git switch -c <ブランチ名>',
        summary: '現在のコミットから新しいブランチを作成し、そのまま切り替えます。',
        example: 'git switch -c feature/greeting',
        tip: 'main を直接編集せず、機能追加や修正ごとにブランチを切るのが実務の基本です。',
      },
      {
        command: 'git switch <ブランチ名>',
        summary: '既存のブランチへ切り替えます（git checkout と同等）。',
        example: 'git switch main',
      },
      {
        command: 'git merge <ブランチ名>',
        summary: '指定ブランチの変更を現在のブランチへ統合します（Fast-Forward / 3-way）。',
        example: 'git merge feature/greeting',
      },
      {
        command: 'git branch [-a | -d <ブランチ名>]',
        summary: 'ブランチ一覧を表示します。-d でマージ済みの不要ブランチを綺麗に削除できます。',
        example: 'git branch -d hotfix/tax-rate',
      },
      {
        command: 'git cherry-pick <コミットハッシュ>',
        summary: '別ブランチの特定の1コミットだけを現在のブランチへ取り込みます。',
        example: 'git cherry-pick a1b2c3d',
      },
    ],
  },
  {
    id: 'undo',
    label: '取消・退避（Stash）',
    entries: [
      {
        command: 'git restore <ファイル名>',
        summary: 'ワーキングツリーの未ステージ変更を取り消し、直前の状態へ戻します。',
        example: 'git restore debug.js',
        tip: '不要な実験コードやデバッグ出力を安全に元へ戻したい時に活躍します。',
      },
      {
        command: 'git restore --staged <ファイル名>',
        summary: '間違えて git add したファイルのステージングだけを解除します（編集内容は保持）。',
        example: 'git restore --staged secret.txt',
      },
      {
        command: 'git stash',
        summary: 'コミット前の作業途中ファイルを一時退避して、ワーキングツリーをクリーンにします。',
        example: 'git stash',
        tip: '別のPR修正や緊急バグ対応へ急に切り替える必要がある時の救世主です。',
      },
      {
        command: 'git stash list / git stash pop',
        summary: '退避一覧を確認（list）し、作業が終わったら元の変更を取り出して復元（pop）します。',
        example: 'git stash pop',
      },
    ],
  },
  {
    id: 'remote',
    label: 'リモート・タグ',
    entries: [
      {
        command: 'git push -u origin <ブランチ名>',
        summary: 'ローカルブランチをリモート（origin）へ送信し、追跡設定を行います。',
        example: 'git push -u origin feature/api-path',
      },
      {
        command: 'git fetch [origin]',
        summary: 'リモートの最新コミット情報だけをローカルへ取得します（作業ファイルは変更しない）。',
        example: 'git fetch origin',
      },
      {
        command: 'git pull origin <ブランチ名>',
        summary: 'リモートの最新変更を取得して現在のブランチへマージします。競合時はマーカーが挿入されます。',
        example: 'git pull origin main',
      },
      {
        command: 'git tag <タグ名>',
        summary: '現在のコミットにリリースバージョン等の目印（タグ）を付与します。',
        example: 'git tag v2.0.0',
      },
      {
        command: 'git push origin <タグ名> / git push --tags',
        summary: 'ローカルで作成したタグをリモートへ公開します。通常の git push ではタグは送られません。',
        example: 'git push origin v2.0.0',
      },
    ],
  },
  {
    id: 'review',
    label: 'PR・役割の心得',
    entries: [
      {
        command: '開発者ロール（PRを送る側）',
        summary: 'main への直接マージ権限はありません。作業ブランチを Push して PR を作り、差し戻しがあれば同じブランチに追加コミット＆再 Push します。',
        example: '編集 → add → commit → push → PR作成 → 指摘修正 → 再push',
      },
      {
        command: '管理者ロール（レビューで守る側）',
        summary: '必ず Files changed タブで行番号付き差分を確認し、秘密鍵の直書き・ロジックバグ・重要ファイル削除を見抜きます。',
        example: '安全なら Merge / 修正可能なら Request changes / 不要・危険なら Close PR',
        tip: '「動くからOK」ではなく、本番環境を守る最後の砦として差分を精査しましょう。',
      },
      {
        command: 'コンフリクト解消手順',
        summary: '<<<<<<< HEAD / ======= / >>>>>>> origin/main の3つのマーカー行を削除して必要なコードを統合し、保存→add→commit で完了します。',
        example: 'git pull origin main → エディタで解消＆保存 → git add → git commit',
      },
    ],
  },
];

interface CommandGuideModalProps {
  onClose: () => void;
}

/** いつでも無料で開ける日本語Gitコマンド図鑑モーダル（ヒント使用回数にはカウントされない） */
export function CommandGuideModal({ onClose }: CommandGuideModalProps) {
  const [activeCategory, setActiveCategory] = useState<string>('basics');
  const current = GUIDE_CATEGORIES.find((c) => c.id === activeCategory) ?? GUIDE_CATEGORIES[0];

  const getTabIcon = (id: string) => {
    if (id === 'basics') return <Code2 className="h-3.5 w-3.5" />;
    if (id === 'branch') return <GitBranch className="h-3.5 w-3.5" />;
    if (id === 'undo') return <BookOpen className="h-3.5 w-3.5" />;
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
      <div className="flex max-h-[86vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-[#30363d] bg-[#161b22] shadow-2xl animate-modal-pop">
        {/* ヘッダー */}
        <div className="flex items-center justify-between gap-2 border-b border-[#30363d] bg-[#0d1117] px-4 py-3">
          <div className="flex items-center gap-2">
            <GitPullRequest className="h-4 w-4 text-[#58a6ff]" />
            <h2 id="command-guide-title" className="text-sm font-bold text-[#e6edf3]">
              Git コマンド図鑑（リファレンス）
            </h2>
            <span className="rounded-full border border-[#3fb950]/40 bg-[#238636]/15 px-2 py-0.2 text-[10px] font-semibold text-[#56d364]">
              閲覧しても★評価は減りません
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="コマンド図鑑を閉じる"
            className="rounded-md p-1 text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* カテゴリタブ */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-[#30363d] bg-[#161b22] px-3 pt-1.5">
          {GUIDE_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setActiveCategory(cat.id)}
              className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${
                cat.id === activeCategory
                  ? 'border-[#f78166] text-[#e6edf3]'
                  : 'border-transparent text-[#8b949e] hover:text-[#e6edf3]'
              }`}
            >
              {getTabIcon(cat.id)}
              <span>{cat.label}</span>
            </button>
          ))}
        </div>

        {/* コマンド一覧 */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {current.entries.map((item) => (
            <div
              key={item.command}
              className="rounded-lg border border-[#30363d] bg-[#0d1117] p-3 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <code className="font-mono text-xs font-bold text-[#79c0ff]">
                  {item.command}
                </code>
                <span className="rounded border border-[#21262d] bg-[#161b22] px-2 py-0.5 font-mono text-[11px] text-[#3fb950]">
                  例: {item.example}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-[#c9d1d9]">{item.summary}</p>
              {item.tip && (
                <p className="text-[11px] text-[#e3b341]">💡 {item.tip}</p>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
