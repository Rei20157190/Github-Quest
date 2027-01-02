import { Bot, FlaskConical, GitPullRequest, Layers, RotateCcw, Users } from 'lucide-react';
import { ROLE_META, type PlayerRole } from '../game/roles.ts';
import {
  getSandboxPresetMeta,
  SANDBOX_PRESETS,
  type SandboxPresetId,
} from '../game/sandbox.ts';

interface SandboxBannerProps {
  role: PlayerRole;
  presetId: SandboxPresetId;
  onSelectPreset: (presetId: SandboxPresetId) => void;
  onChangeRole: (role: PlayerRole) => void;
  onSimulateTeammatePush: () => void;
  onSimulateIncomingPr: () => void;
  onResetSandbox: () => void;
}

const ALL_ROLES: PlayerRole[] = ['solo', 'developer', 'maintainer', 'collaborator'];

/** フリー演習サンドボックス上部に表示するコントロールパネル（演習プリセット切替・役割切替・Botイベント発生） */
export function SandboxBanner({
  role,
  presetId,
  onSelectPreset,
  onChangeRole,
  onSimulateTeammatePush,
  onSimulateIncomingPr,
  onResetSandbox,
}: SandboxBannerProps) {
  const currentPreset = getSandboxPresetMeta(presetId);

  return (
    <section
      aria-label="フリー演習サンドボックス操作パネル"
      className="rounded-lg border border-[#388bfd]/45 bg-[#161b22] overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[#1c2128]/80 px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#388bfd]/50 bg-[#1f6feb]/20 px-2.5 py-0.5 font-mono text-[11px] font-bold text-[#79c0ff]">
            <FlaskConical className="h-3.5 w-3.5" />
            SANDBOX
          </span>
          <span className="text-xs sm:text-sm font-bold text-[#e6edf3]">
            フリー演習サンドボックス
          </span>
          <span className="hidden lg:inline text-xs text-[#8b949e] truncate">
            {currentPreset.description}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs text-[#8b949e]">
            <Layers className="h-3.5 w-3.5 text-[#79c0ff]" />
            <span className="hidden sm:inline">プリセット:</span>
            <select
              id="sandbox-preset-select"
              aria-label="サンドボックス演習プリセット"
              value={presetId}
              onChange={(e) => onSelectPreset(e.target.value as SandboxPresetId)}
              className="rounded-md border border-[#30363d] bg-[#0d1117] px-2 py-1 text-xs font-medium text-[#e6edf3] focus:border-[#58a6ff] focus:outline-none"
            >
              {SANDBOX_PRESETS.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.label}
                </option>
              ))}
            </select>
          </label>

          <button
            id="sandbox-reset-btn"
            type="button"
            onClick={onResetSandbox}
            className="inline-flex items-center gap-1 rounded-md border border-[#30363d] bg-[#21262d] px-2.5 py-1 text-xs text-[#8b949e] hover:border-[#f85149]/50 hover:text-[#ff7b72] transition-colors"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>初期化</span>
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#21262d] px-4 py-2.5">
        {/* 役割リアルタイム切替 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#8b949e] mr-1">
            <Users className="h-3.5 w-3.5" />
            現在の役割:
          </span>
          {ALL_ROLES.map((r) => {
            const active = r === role;
            const meta = ROLE_META[r];
            return (
              <button
                key={r}
                id={`sandbox-role-${r}`}
                type="button"
                onClick={() => onChangeRole(r)}
                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors ${
                  active
                    ? 'border-[#58a6ff] bg-[#1f6feb]/25 text-[#e6edf3]'
                    : 'border-[#30363d] bg-[#0d1117] text-[#8b949e] hover:text-[#e6edf3]'
                }`}
              >
                {meta.shortLabel}
              </button>
            );
          })}
        </div>

        {/* Botイベントシミュレータ */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            id="sandbox-sim-push-btn"
            type="button"
            onClick={onSimulateTeammatePush}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#d29922]/50 bg-[#d29922]/15 px-2.5 py-1 text-xs font-medium text-[#e3b341] hover:bg-[#d29922]/25 transition-colors"
          >
            <Bot className="h-3.5 w-3.5" />
            <span>origin/main を他メンバー更新</span>
          </button>

          <button
            id="sandbox-sim-pr-btn"
            type="button"
            onClick={onSimulateIncomingPr}
            className="inline-flex items-center gap-1.5 rounded-md border border-[#3fb950]/50 bg-[#238636]/20 px-2.5 py-1 text-xs font-medium text-[#56d364] hover:bg-[#238636]/30 transition-colors"
          >
            <GitPullRequest className="h-3.5 w-3.5" />
            <span>レビュー用PRを自動生成</span>
          </button>
        </div>
      </div>
    </section>
  );
}
