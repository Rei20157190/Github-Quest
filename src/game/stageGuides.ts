import type { RepoMainTab } from '../components/RepositoryWorkspace.tsx';
import type { StageDefinition } from './stageTypes.ts';

/** ステージ開始前に読む解説パートのデータ */
export interface StageBriefingData {
  headline: string;
  whyItMatters: string;
  keyPoints: string[];
  recommendedTabLabel: string;
}

/** スポットライトチュートリアルの1ステップ */
export interface SpotlightStep {
  id: string;
  title: string;
  description: string;
  /** ハイライト対象の CSS セレクタ（未発見時は fallbackSelector へフォールバック） */
  targetSelector: string;
  fallbackSelector?: string;
  /** このステップ表示時に自動切替するリポジトリタブ */
  tab?: RepoMainTab;
  /** モバイル表示時に自動切替するペイン */
  mobilePane?: 'github' | 'terminal';
  /** 下部に小さく添える操作ヒント */
  actionHint?: string;
}

const WORLD_WHY_IT_MATTERS: Record<number, { why: string; points: string[] }> = {
  1: {
    why: '履歴管理の基本が身についていないと、「いつ・誰が・何を壊したか」を追えず、修正漏れや機密誤コミットに直結します。',
    points: [
      '変更前後に `git status` と `git diff` で自分の意図通りか確認する',
      '1 つのコミットに 1 つの目的だけを収め、後から戻しやすくする',
      '間違えてステージしたファイルは `git restore --staged` で冷静に外す',
    ],
  },
  2: {
    why: '本番用 `main` と作業ブランチを分ける習慣は、障害のないチーム開発と並行作業の大前提です。',
    points: [
      '新しい修正は必ず `git switch -c` で作業ブランチを作って始める',
      'ファイル移動や削除も `git mv` / `git rm` で履歴に意図を残す',
      '役目を終えたマージ済みブランチは `-d` で整理し見通しを保つ',
    ],
  },
  3: {
    why: '開発者ロールでは直接 `main` を書き換えず、PR を通じてレビューとCIの安全網を通すことでチーム全体の品質を守ります。',
    points: [
      '差し戻しが来たら同じブランチへ追加コミットして再 Push する',
      '`.env` やログなどの不要・機密ファイルは `.gitignore` で根本防止する',
      '急ぎの割り込み作業は `git stash` で退避して安全に切り替える',
    ],
  },
  4: {
    why: '管理者（レビュアー）の目は、秘密鍵流出・XSS・計算バグ・重要ファイル誤削除が本番へ届く最後の砦です。',
    points: [
      '必ず `Files changed` タブで1行ずつ差分（Unified / Split）を読む',
      '修正できる問題は `Request changes`、危険で不要なPRは `Close` する',
      '同じミスが繰り返されないよう CI やルール化で仕組みとして防ぐ',
    ],
  },
  5: {
    why: '複数人が同時に開発すれば競合（コンフリクト）は必ず起きます。仕組みを知っていれば落ち着いて安全に統合できます。',
    points: [
      'Push 前に拒否されたら慌てず `git pull origin main` で最新を取り込む',
      'コンフリクトマーカーを解消したら必ず動作・内容を見直してコミットする',
      'リリース節目にはタグ（`v2.0.0` 等）を打ち、どの版が本番か明確にする',
    ],
  },
  6: {
    why: '人為的なミスはゼロにできません。重要なのは「履歴を壊さず安全に巻き戻す」「消えた作業を救出する」引き出しを持つことです。',
    points: [
      'Push 済み履歴の取り消しには `--hard` ではなく安全な `git revert` を使う',
      'ローカルの直前修正は `--amend`、やり直しは `reset --soft` を選ぶ',
      '誤って消したように見えても `git reflog` に多くの救出手がかりが残る',
    ],
  },
  7: {
    why: '緊急バックポートや履歴整理、原因調査の技を使い分けると、大規模リポジトリでも迷わず正確に意思決定できます。',
    points: [
      '特定コミットだけの移植は `git cherry-pick` を使う',
      '公開前の作業ブランチを綺麗にする際は `git rebase main` が有効',
      '既存コードの意図を調べる時は `git blame` と履歴検索で背景を読む',
    ],
  },
  8: {
    why: '変更量が増えた現場ほど「最速でバグを絞り込む力（bisect）」と「安全に履歴を更新する力（force-with-lease）」が効いてきます。',
    points: [
      '破壊的な `clean -f` や `branch -D` の前には必ず状態を確認する',
      'リベース後の再 Push は他人の作業を消さない `--force-with-lease` を選ぶ',
      '`git bisect` は数十〜数千コミットの中から O(log N) で原因を特定できる',
    ],
  },
  9: {
    why: 'エンタープライズ運用では、単一ファイルの修正だけでなくリポジトリ横断の監査・SQLi等の脆弱性検閲・クリーンな統合戦略が求められます。',
    points: [
      '置換や廃止対応は目視に頼らず `git grep` で全ファイルを横断確認する',
      '細かい WIP コミットは `Squash and merge` でPR単位に束ねて整理する',
      'マージ後の不要なリモートブランチは `--delete` で掃除して衛生を保つ',
    ],
  },
  10: {
    why: 'コードを書く前の「Issue 設計とトリアージ」が曖昧だと、重複作業・仕様ズレ・肥大化PRが発生しチーム全体が停滞します。',
    points: [
      '作業開始時に自分を担当アサインし、`Closes #N` でPRと紐付けて証跡を残す',
      '再現手順が不足する報告には `needs-repro` で丁寧に情報提供を依頼する',
      '関係ない「ついで修正」は切り離し、1 Issue / 1 PR の最小差分に保つ',
    ],
  },
  11: {
    why: '深夜の誤削除や誤ブランチ操作・本番 P0 障害はどの現場でも起こり得ます。手順を知っていればパニックにならず確実に復旧できます。',
    points: [
      'まず障害の「止血（revert）」を優先し、原因究明と再発防止は落ち着いて行う',
      '誤削除ファイルは `git restore --source=<ref>`、削除ブランチは `reflog` で救出する',
      '間違えて `main` にコミットしたら、先に新ブランチへ退避してから `main` を戻す',
    ],
  },
};

const TAB_LABELS: Record<RepoMainTab, string> = {
  code: 'Code タブ（ファイル編集・確認）',
  issues: 'Issues タブ（課題確認・トリアージ・起票）',
  pulls: 'Pull requests タブ（PR作成・差分レビュー・マージ）',
  commits: 'Commits タブ（履歴グラフ・SHA確認）',
};

/** ステージ開始時に表示する「説明を読むパート」の内容を組み立てる */
export function getStageBriefing(stage: StageDefinition): StageBriefingData {
  const worldMeta = WORLD_WHY_IT_MATTERS[stage.worldId] ?? WORLD_WHY_IT_MATTERS[1];
  return {
    headline: stage.subtitle,
    whyItMatters: worldMeta.why,
    keyPoints: worldMeta.points,
    recommendedTabLabel: TAB_LABELS[stage.defaultTab],
  };
}

/**
 * ステージごとのスポットライトチュートリアル手順を生成する。
 * これから操作するボタン・領域以外を暗くして、1ステップずつ迷わず進める構成にする。
 */
export function getStageTutorialSteps(stage: StageDefinition): SpotlightStep[] {
  const steps: SpotlightStep[] = [
    {
      id: 'mission-goal',
      title: 'クリア条件を確認しよう',
      description: `STAGE ${stage.code} の達成目標がここにリアルタイム表示されます。操作が完了するたび自動で緑チェックに変わります。`,
      targetSelector: '#mission-checklist',
      fallbackSelector: '#mission-panel-root',
      mobilePane: 'github',
      actionHint: '迷ったときは上の「ステージ解説」「ヒント」ボタンをいつでも見返せます。',
    },
  ];

  // ステージの主役タブに応じた案内ステップを追加
  if (stage.defaultTab === 'issues') {
    steps.push({
      id: 'open-issues-tab',
      title: 'Issues タブを確認する',
      description: '課題の確認・担当アサイン・ラベル付け・新規障害 Issue の起票はここで行います。',
      targetSelector: '#repo-tab-issues',
      tab: 'issues',
      mobilePane: 'github',
    });
    if (stage.id === '10-4' || stage.id === '11-4') {
      steps.push({
        id: 'new-issue-btn',
        title: 'ここから障害 Issue を起票する',
        description: 'まずは「New issue」を押して、incident ラベル付きで現在のインシデントを記録しましょう。',
        targetSelector: '#new-issue-btn',
        fallbackSelector: '#issues-list-panel',
        tab: 'issues',
        mobilePane: 'github',
        actionHint: '起票した Issue 番号（#1 など）は後の PR で「Closes #1」として使います。',
      });
    } else {
      steps.push({
        id: 'issues-list',
        title: '一覧から対象の Issue を開く',
        description: '各 Issue をクリックすると、詳細・担当アサインボタン・ラベル切替・コメント返信・Close 操作が使えます。',
        targetSelector: '#issues-list-panel',
        fallbackSelector: '#repo-tab-issues',
        tab: 'issues',
        mobilePane: 'github',
      });
    }
  } else if (stage.defaultTab === 'pulls') {
    steps.push({
      id: 'open-pulls-tab',
      title: 'Pull requests タブを確認する',
      description: '届いている PR の確認・差分レビュー（Files changed）・差し戻し・マージをここで行います。',
      targetSelector: '#repo-tab-pulls',
      tab: 'pulls',
      mobilePane: 'github',
    });
    steps.push({
      id: 'pulls-panel',
      title: 'PR を開いて Files changed を必ず見る',
      description: 'タイトルだけで判断せず、各 PR の差分を精査して秘密鍵・脆弱性・バグを見抜きましょう。',
      targetSelector: '#pr-list-panel',
      fallbackSelector: '#new-pr-btn',
      tab: 'pulls',
      mobilePane: 'github',
    });
  } else if (stage.defaultTab === 'commits') {
    steps.push({
      id: 'open-commits-tab',
      title: 'Commits グラフで履歴を把握する',
      description: 'ブランチの分岐・HEAD / origin/* の位置・タグやコミット SHA をひと目で確認できます。',
      targetSelector: '#repo-tab-commits',
      tab: 'commits',
      mobilePane: 'github',
      actionHint: '各行の SHA ボタンを押すとターミナル入力欄へ 1 クリックで貼り付けられます。',
    });
  } else {
    steps.push({
      id: 'open-code-tab',
      title: 'Code タブでファイルを確認・編集する',
      description: '左の一覧から対象ファイルを選び、右のエディタで編集して「保存」ボタンを押します。',
      targetSelector: '#repo-tab-code',
      tab: 'code',
      mobilePane: 'github',
    });
    steps.push({
      id: 'code-editor',
      title: '編集後に「保存」を忘れずに押す',
      description: 'エディタを書き換えたら「保存」（または Ctrl/Cmd+S）を押すことでワーキングツリーへ反映されます。',
      targetSelector: '#save-file-btn',
      fallbackSelector: '#code-editor-textarea',
      tab: 'code',
      mobilePane: 'github',
    });
  }

  // PR作成が関わる開発者/共同開発ステージでは PR タブの位置も軽く案内
  if (
    stage.defaultTab !== 'pulls' &&
    (stage.role === 'developer' || stage.role === 'collaborator')
  ) {
    steps.push({
      id: 'pulls-tab-link',
      title: 'Push 後はここから PR を作成',
      description: 'ブランチを Push したあと「Pull requests」タブを開き、「New pull request」から PR を送信します。',
      targetSelector: '#repo-tab-pulls',
      tab: stage.defaultTab,
      mobilePane: 'github',
    });
  }

  // ターミナルのクイックチップ＆コマンド入力欄
  steps.push({
    id: 'terminal-chips',
    title: 'クイック入力チップを活用する',
    description: 'スマホでも入力しやすいよう、今の状況で使う Git コマンド候補がここに並びます。タップで即実行・入力できます。',
    targetSelector: '#terminal-quick-chips',
    fallbackSelector: '#terminal-command-input',
    mobilePane: 'terminal',
  });

  steps.push({
    id: 'terminal-input',
    title: 'ここから Git コマンドを実行！',
    description: `学ぶコマンド（${stage.commandsLearned.join(' / ')}）をここに入力して Enter で実行しましょう。これで準備完了です！`,
    targetSelector: '#terminal-command-input',
    mobilePane: 'terminal',
    actionHint: 'Tab キーでコマンドやブランチ名を補完できます。↑↓キーで履歴も呼び出せます。',
  });

  return steps;
}
