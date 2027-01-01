import { AlertTriangle, Bell, CheckCircle2, ShieldAlert, X } from 'lucide-react';
import type { BotNotification } from '../game/stages.ts';
import { RichInlineText } from './RichInlineText.tsx';

export interface ToastItem extends BotNotification {
  id: string;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

/** Botイベント等のリアルタイム通知トースト（操作ボタンを遮らない右下配置・最大3件表示） */
export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;
  const visibleToasts = toasts.slice(-3);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 left-4 z-40 flex w-[calc(100vw-2rem)] max-w-sm flex-col gap-2"
    >
      {visibleToasts.map((toast) => {
        const style =
          toast.tone === 'success'
            ? { border: 'border-[#3fb950]/60', bg: 'bg-[#161b22]', icon: <CheckCircle2 className="h-4 w-4 text-[#3fb950]" /> }
            : toast.tone === 'warning'
              ? { border: 'border-[#d29922]/60', bg: 'bg-[#161b22]', icon: <AlertTriangle className="h-4 w-4 text-[#e3b341]" /> }
              : toast.tone === 'danger'
                ? { border: 'border-[#f85149]/60', bg: 'bg-[#161b22]', icon: <ShieldAlert className="h-4 w-4 text-[#f85149]" /> }
                : { border: 'border-[#388bfd]/60', bg: 'bg-[#161b22]', icon: <Bell className="h-4 w-4 text-[#58a6ff]" /> };

        return (
          <div
            key={toast.id}
            className={`pointer-events-auto flex items-start gap-2.5 rounded-lg border ${style.border} ${style.bg} p-3 shadow-xl animate-fade-slide-in`}
          >
            <div className="mt-0.5 shrink-0">{style.icon}</div>
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="text-xs font-bold text-[#e6edf3]">{toast.title}</div>
              <div className="text-xs leading-relaxed text-[#c9d1d9]">
                <RichInlineText text={toast.body} />
              </div>
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              aria-label="通知を閉じる"
              className="shrink-0 rounded p-0.5 text-[#8b949e] hover:bg-[#21262d] hover:text-[#e6edf3]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
