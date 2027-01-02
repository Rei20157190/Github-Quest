import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles, X } from 'lucide-react';
import type { SpotlightStep } from '../game/stageGuides.ts';

interface SpotlightRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

interface SpotlightTutorialProps {
  steps: SpotlightStep[];
  onStepActivate: (step: SpotlightStep) => void;
  onFinish: () => void;
}

const PAD = 6;

/**
 * これから押すボタン・操作領域以外を 4 枚の軽量固定スクリムで暗転し、
 * 1 ステップずつ分かりやすく案内するスポットライトチュートリアル。
 * スマートフォン 390px 幅でもツールチップが画面外にはみ出さず 60fps で動作する。
 */
export function SpotlightTutorial({
  steps,
  onStepActivate,
  onFinish,
}: SpotlightTutorialProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<SpotlightRect | null>(null);
  const [viewport, setViewport] = useState<{ w: number; h: number }>({
    w: typeof window === 'undefined' ? 1280 : window.innerWidth,
    h: typeof window === 'undefined' ? 720 : window.innerHeight,
  });

  const currentStep = steps[stepIndex];
  const isFirst = stepIndex === 0;
  const isLast = stepIndex === steps.length - 1;

  const measureCurrentTarget = useCallback(() => {
    if (!currentStep) return;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    setViewport({ w: vw, h: vh });

    const findVisibleEl = (selector: string | undefined): HTMLElement | null => {
      if (!selector) return null;
      const el = document.querySelector<HTMLElement>(selector);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return null;
      return el;
    };

    const el =
      findVisibleEl(currentStep.targetSelector) ??
      findVisibleEl(currentStep.fallbackSelector);

    if (!el) {
      setTargetRect(null);
      return;
    }

    const r = el.getBoundingClientRect();
    const top = Math.max(0, r.top - PAD);
    const left = Math.max(0, r.left - PAD);
    const right = Math.min(vw, r.right + PAD);
    const bottom = Math.min(vh, r.bottom + PAD);
    setTargetRect({
      top,
      left,
      width: Math.max(0, right - left),
      height: Math.max(0, bottom - top),
    });
  }, [currentStep]);

  // ステップ切替時にタブ/ペインを自動切替し、DOM更新後のフレームでスクロール＆計測する
  useEffect(() => {
    if (!currentStep) return;
    onStepActivate(currentStep);

    let raf1 = 0;
    let raf2 = 0;
    let raf3 = 0;
    raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        const el =
          document.querySelector<HTMLElement>(currentStep.targetSelector) ??
          (currentStep.fallbackSelector
            ? document.querySelector<HTMLElement>(currentStep.fallbackSelector)
            : null);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
        }
        measureCurrentTarget();
        raf3 = window.requestAnimationFrame(measureCurrentTarget);
      });
    });

    const settleTimer = window.setTimeout(measureCurrentTarget, 260);
    const handleResizeOrScroll = () => {
      window.requestAnimationFrame(measureCurrentTarget);
    };
    window.addEventListener('resize', handleResizeOrScroll);
    window.addEventListener('scroll', handleResizeOrScroll, true);

    return () => {
      window.cancelAnimationFrame(raf1);
      window.cancelAnimationFrame(raf2);
      window.cancelAnimationFrame(raf3);
      window.clearTimeout(settleTimer);
      window.removeEventListener('resize', handleResizeOrScroll);
      window.removeEventListener('scroll', handleResizeOrScroll, true);
    };
  }, [currentStep, onStepActivate, measureCurrentTarget]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onFinish();
      } else if (e.key === 'ArrowRight') {
        setStepIndex((i) => Math.min(steps.length - 1, i + 1));
      } else if (e.key === 'ArrowLeft') {
        setStepIndex((i) => Math.max(0, i - 1));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onFinish, steps.length]);

  if (!currentStep) return null;

  // ツールチップ位置を画面幅内に収めて上下へ自動配置
  const cardWidth = Math.min(340, Math.max(260, viewport.w - 24));
  const placeBelow = targetRect
    ? targetRect.top + targetRect.height + 190 <= viewport.h ||
      targetRect.top < viewport.h / 2
    : true;

  const tooltipLeft = targetRect
    ? Math.max(12, Math.min(viewport.w - cardWidth - 12, targetRect.left + targetRect.width / 2 - cardWidth / 2))
    : Math.max(12, (viewport.w - cardWidth) / 2);

  const tooltipStyle: React.CSSProperties = targetRect
    ? placeBelow
      ? {
          top: Math.min(viewport.h - 210, targetRect.top + targetRect.height + 12),
          left: tooltipLeft,
          width: cardWidth,
        }
      : {
          bottom: Math.min(viewport.h - 140, viewport.h - targetRect.top + 12),
          left: tooltipLeft,
          width: cardWidth,
        }
    : {
        top: Math.max(24, (viewport.h - 200) / 2),
        left: tooltipLeft,
        width: cardWidth,
      };

  const scrimBg = 'bg-[#010409]/78';

  return (
    <div
      id="spotlight-tutorial-root"
      role="dialog"
      aria-modal="false"
      aria-label="スポットライト操作ガイド"
      className="fixed inset-0 z-50 pointer-events-none"
    >
      {/* 対象以外を暗くする 4 分割スクリム（対象ボタンの穴はクリック透過） */}
      {targetRect ? (
        <>
          <div
            className={`fixed left-0 right-0 top-0 pointer-events-auto transition-opacity duration-150 ${scrimBg}`}
            style={{ height: targetRect.top }}
          />
          <div
            className={`fixed left-0 right-0 bottom-0 pointer-events-auto transition-opacity duration-150 ${scrimBg}`}
            style={{ top: targetRect.top + targetRect.height }}
          />
          <div
            className={`fixed left-0 pointer-events-auto transition-opacity duration-150 ${scrimBg}`}
            style={{
              top: targetRect.top,
              height: targetRect.height,
              width: targetRect.left,
            }}
          />
          <div
            className={`fixed right-0 pointer-events-auto transition-opacity duration-150 ${scrimBg}`}
            style={{
              top: targetRect.top,
              height: targetRect.height,
              left: targetRect.left + targetRect.width,
            }}
          />
          {/* 青色ハイライトリング（クリック透過） */}
          <div
            className="fixed pointer-events-none rounded-lg border-2 border-[#58a6ff] animate-spotlight-ring"
            style={{
              top: targetRect.top,
              left: targetRect.left,
              width: targetRect.width,
              height: targetRect.height,
            }}
          />
        </>
      ) : (
        <div className={`fixed inset-0 pointer-events-auto ${scrimBg}`} />
      )}

      {/* 案内ツールチップカード */}
      <div
        id="spotlight-tooltip"
        style={tooltipStyle}
        className="fixed pointer-events-auto rounded-xl border border-[#58a6ff]/60 bg-[#161b22] p-4 shadow-2xl animate-modal-pop space-y-2.5"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#79c0ff]">
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="font-mono">
              STEP {stepIndex + 1} / {steps.length}
            </span>
          </div>
          <button
            id="spotlight-skip-btn"
            type="button"
            onClick={onFinish}
            aria-label="チュートリアルをスキップ"
            className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
          >
            <span>スキップ</span>
            <X className="h-3 w-3" />
          </button>
        </div>

        <div className="space-y-1">
          <h3 className="text-sm font-bold text-[#e6edf3]">{currentStep.title}</h3>
          <p className="text-xs leading-relaxed text-[#c9d1d9]">{currentStep.description}</p>
          {currentStep.actionHint && (
            <p className="pt-0.5 text-[11px] text-[#e3b341]">{currentStep.actionHint}</p>
          )}
        </div>

        {/* 進捗ドット＆ナビゲーション */}
        <div className="flex items-center justify-between gap-2 border-t border-[#21262d] pt-2.5">
          <div className="flex items-center gap-1">
            {steps.map((s, idx) => (
              <span
                key={s.id}
                className={`h-1.5 rounded-full transition-all ${
                  idx === stepIndex ? 'w-4 bg-[#58a6ff]' : idx < stepIndex ? 'w-1.5 bg-[#3fb950]' : 'w-1.5 bg-[#30363d]'
                }`}
              />
            ))}
          </div>

          <div className="flex items-center gap-1.5">
            {!isFirst && (
              <button
                id="spotlight-prev-btn"
                type="button"
                onClick={() => setStepIndex((i) => Math.max(0, i - 1))}
                className="inline-flex items-center gap-0.5 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1 text-xs font-medium text-[#e6edf3] hover:bg-[#30363d]"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                戻る
              </button>
            )}
            <button
              id="spotlight-next-btn"
              type="button"
              onClick={() => {
                if (isLast) {
                  onFinish();
                } else {
                  setStepIndex((i) => Math.min(steps.length - 1, i + 1));
                }
              }}
              className="inline-flex items-center gap-0.5 rounded-md bg-[#238636] px-3 py-1 text-xs font-semibold text-white hover:bg-[#2ea043] active:scale-[0.98] transition-all"
            >
              <span>{isLast ? 'はじめる' : '次へ'}</span>
              {!isLast && <ChevronRight className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
