import { GitBranch } from 'lucide-react';

/**
 * GitRole Quest 初期プレースホルダーコンポーネント。
 * 後続のコミットで Git エンジン・GitHub 風 UI・キャンペーンシステムを組み込む。
 */
export default function App() {
  return (
    <div className="min-h-screen bg-[#0d1117] text-[#e6edf3] flex items-center justify-center p-6">
      <div className="max-w-lg w-full rounded-xl border border-[#30363d] bg-[#161b22] p-8 text-center">
        <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-[#30363d] bg-[#0d1117] text-[#58a6ff]">
          <GitBranch className="h-6 w-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight">GitRole Quest</h1>
        <p className="mt-2 text-sm text-[#8b949e]">
          開発者 ⇄ 管理者の役割切り替えで学ぶ実践Git学習ゲーム
        </p>
      </div>
    </div>
  );
}
