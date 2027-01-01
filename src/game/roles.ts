/** ステージごとのプレイヤー役割 */
export type PlayerRole = 'solo' | 'developer' | 'maintainer' | 'collaborator';

/** 役割ごとの操作権限 */
export interface RolePermissions {
  canEditFiles: boolean;
  canCreatePullRequest: boolean;
  canReviewPullRequest: boolean;
  canMergePullRequest: boolean;
  mergeDisabledReason?: string;
}

/** 役割メタデータ */
export interface RoleMeta {
  label: string;
  shortLabel: string;
  description: string;
  badgeClass: string;
  permissions: RolePermissions;
}

export const ROLE_META: Record<PlayerRole, RoleMeta> = {
  solo: {
    label: '個人開発ロール',
    shortLabel: '個人',
    description: 'ローカルリポジトリで自由にブランチ作成・コミット・マージを行えます。',
    badgeClass: 'border-[#388bfd]/40 bg-[#388bfd]/15 text-[#79c0ff]',
    permissions: {
      canEditFiles: true,
      canCreatePullRequest: true,
      canReviewPullRequest: false,
      canMergePullRequest: true,
    },
  },
  developer: {
    label: '開発者ロール（PR送信側）',
    shortLabel: '開発者',
    description: 'コード変更・Push・PR作成を担当します。mainへのマージ権限は管理者に限定されています。',
    badgeClass: 'border-[#3fb950]/40 bg-[#238636]/20 text-[#56d364]',
    permissions: {
      canEditFiles: true,
      canCreatePullRequest: true,
      canReviewPullRequest: false,
      canMergePullRequest: false,
      mergeDisabledReason:
        '開発者ロールにはマージ権限がありません。管理者のレビュー承認・マージを待ちましょう。',
    },
  },
  maintainer: {
    label: '管理者ロール（レビュー・保護側）',
    shortLabel: '管理者',
    description:
      '届いたPRの差分を精査し、問題があれば差し戻し（Request changes）、安全ならマージしてmainを守ります。',
    badgeClass: 'border-[#f0883e]/40 bg-[#d29922]/20 text-[#f0883e]',
    permissions: {
      canEditFiles: true,
      canCreatePullRequest: true,
      canReviewPullRequest: true,
      canMergePullRequest: true,
    },
  },
  collaborator: {
    label: '共同開発ロール（コンフリクト解消）',
    shortLabel: '共同開発',
    description: '他メンバーの変更をpullで取り込み、競合を解消してPush・PRマージまで完遂します。',
    badgeClass: 'border-[#39c5cf]/40 bg-[#39c5cf]/15 text-[#56d4dd]',
    permissions: {
      canEditFiles: true,
      canCreatePullRequest: true,
      canReviewPullRequest: false,
      canMergePullRequest: true,
    },
  },
};

export function getRolePermissions(role: PlayerRole): RolePermissions {
  return ROLE_META[role].permissions;
}
