import { Lightbulb } from 'lucide-react';
import type { DevTip } from '../game/devTips.ts';

interface ScreenTransitionOverlayProps {
  label: string;
  tip: DevTip;
  onSkip: () => void;
}

/**
 * 画面遷移時に表示する軽量 Loading... & 開発Tips オーバーレイ。
 * transform / opacity のみで駆動し、スマートフォンでもラグなく滑らかに表示される。
 */
export function ScreenTransitionOverlay({
  label,
  tip,
  onSkip,
}: ScreenTransitionOverlayProps) {
  return (
    <div
      id="screen-transition-overlay"
      role="status"
      aria-live="polite"
      onClick={onSkip}
      className="fixed inset-0 z-60 flex items-center justify-center bg-[#0d1117]/95 p-4 animate-fade-slide-in"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md space-y-5 text-center"
      >
        {/* Git ブランチ結節点風の軽量 SVG ローダー */}
        <div className="mx-auto flex flex-col items-center gap-3">
          <svg
            aria-hidden="true"
            width="104"
            height="36"
            viewBox="0 0 104 36"
            className="overflow-visible"
          >
            <path
              d="M16 18 H88"
              stroke="#30363d"
              strokeWidth="2.5"
              strokeLinecap="round"
            />
            <path
              d="M38 18 C 46 18, 46 7, 56 7 H72"
              fill="none"
              stroke="#238636"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <circle cx="16" cy="18" r="5" fill="#58a6ff" className="animate-branch-node-1" />
            <circle cx="52" cy="18" r="5" fill="#3fb950" className="animate-branch-node-2" />
            <circle cx="72" cy="7" r="4" fill="#3fb950" className="animate-branch-node-2" />
            <circle cx="88" cy="18" r="5" fill="#f0883e" className="animate-branch-node-3" />
          </svg>

          <div className="flex items-center justify-center gap-1 font-mono text-sm font-semibold text-[#e6edf3]">
            <span>Loading</span>
            <span className="inline-flex gap-0.5 pt-0.5">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#58a6ff] animate-loading-dot-1" />
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#3fb950] animate-loading-dot-2" />
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-[#f0883e] animate-loading-dot-3" />
            </span>
          </div>

          <p className="text-xs text-[#8b949e]">{label}</p>
        </div>

        {/* scaleX プログレスバー */}
        <div className="h-1 w-full overflow-hidden rounded-full bg-[#21262d]">
          <div className="h-full w-full rounded-full bg-[#3fb950] animate-loading-progress" />
        </div>

        {/* 開発全体に関する実践 Tip カード */}
        <div className="rounded-lg border border-[#30363d] bg-[#161b22] p-4 text-left space-y-1.5">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 font-semibold text-[#e3b341]">
              <Lightbulb className="h-3.5 w-3.5 shrink-0" />
              DEV TIP
            </span>
            <span className="rounded border border-[#30363d] bg-[#0d1117] px-2 py-0.5 text-[10px] text-[#8b949e]">
              {tip.category}
            </span>
          </div>
          <div className="text-xs sm:text-sm font-bold text-[#e6edf3]">{tip.title}</div>
          <p className="text-xs leading-relaxed text-[#c9d1d9]">{tip.body}</p>
        </div>

        <button
          id="transition-skip-btn"
          type="button"
          onClick={onSkip}
          className="text-[11px] font-medium text-[#6e7681] hover:text-[#e6edf3] transition-colors"
        >
          タップしてスキップ
        </button>
      </div>
    </div>
  );
}
