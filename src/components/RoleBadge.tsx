import { Code2, GitMerge, ShieldCheck, User } from 'lucide-react';
import { ROLE_META, type PlayerRole } from '../game/roles.ts';

interface RoleBadgeProps {
  role: PlayerRole;
  compact?: boolean;
}

/** 現在の役割を示すGitHub風バッジコンポーネント */
export function RoleBadge({ role, compact = false }: RoleBadgeProps) {
  const meta = ROLE_META[role];
  const Icon =
    role === 'solo'
      ? User
      : role === 'developer'
        ? Code2
        : role === 'maintainer'
          ? ShieldCheck
          : GitMerge;

  return (
    <span
      title={meta.description}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold tracking-wide ${meta.badgeClass}`}
    >
      <Icon className="h-3.5 w-3.5 shrink-0" />
      <span>{compact ? meta.shortLabel : meta.label}</span>
    </span>
  );
}
