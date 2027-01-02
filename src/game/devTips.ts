/**
 * 画面遷移中の Loading... 画面で表示する、開発全体に関する実践 Tips。
 * Git/GitHub の操作に限らず、インシデント対応・人為的ミス防止・設計・テスト・セキュリティ・チーム運用のコツを収録する。
 */

export type DevTipCategory =
  | 'インシデント対応'
  | 'ミス防止・安全運用'
  | '設計・テスト'
  | 'チーム開発・Issue'
  | 'セキュリティ・CI/CD';

export interface DevTip {
  id: string;
  category: DevTipCategory;
  title: string;
  body: string;
  /** 関連度の高いワールド番号（遷移先に合わせた重み付け用） */
  preferredWorlds?: number[];
}

export const DEV_TIPS: ReadonlyArray<DevTip> = [
  // インシデント対応
  {
    id: 'tip-stop-bleeding',
    category: 'インシデント対応',
    title: '原因究明より先に「止血」を優先する',
    body: '本番障害が起きたら、まずロールバック（revert）や機能フラグOFFでユーザーへの影響を止め、落ち着いてから根本原因を調べましょう。',
    preferredWorlds: [6, 8, 11],
  },
  {
    id: 'tip-blameless-postmortem',
    category: 'インシデント対応',
    title: '犯人探しではなく「仕組みの改善」を議論する',
    body: 'ポストモーテム（振り返り）では「誰が間違えたか」ではなく「なぜ人為的ミスが本番に到達できたか」を分析し、自動テストや権限設定で再発を防ぎます。',
    preferredWorlds: [4, 9, 11],
  },
  {
    id: 'tip-incident-timeline',
    category: 'インシデント対応',
    title: '障害対応中はタイムラインをリアルタイムに残す',
    body: '「いつ検知し、何を実行し、どう変化したか」を Issue やチャットに時刻付きで記録しておくと、引き継ぎ・復旧判断・事後報告が格段に速くなります。',
    preferredWorlds: [10, 11],
  },
  {
    id: 'tip-structured-logs',
    category: 'インシデント対応',
    title: 'ログには追跡IDを残し、秘密情報は必ずマスクする',
    body: 'requestId や userId（ハッシュ化可）を構造化ログに残すと障害調査が数倍速くなります。ただしパスワードやAPIトークン・個人情報は絶対に出力しないでください。',
    preferredWorlds: [4, 9, 11],
  },
  {
    id: 'tip-alert-actionable',
    category: 'インシデント対応',
    title: 'アラートは「今すぐ行動が必要なもの」だけ鳴らす',
    body: '頻繁に無視される警告（オオカミ少年アラート）が増えると重大障害を見落とします。通知閾値を見直し、対応手順書（Runbook）のリンクを添えるのが定石です。',
    preferredWorlds: [11],
  },
  // ミス防止・安全運用
  {
    id: 'tip-dry-run-first',
    category: 'ミス防止・安全運用',
    title: '破壊的操作の前は必ずドライランを挟む',
    body: 'git clean -n や DB の DELETE 前に SELECT で対象件数を見るなど、「実行したら何が消えるか」を事前確認する癖が大きな事故を防ぎます。',
    preferredWorlds: [8, 11],
  },
  {
    id: 'tip-backup-restore-drill',
    category: 'ミス防止・安全運用',
    title: 'バックアップは「復元テスト」をして初めて機能する',
    body: '自動バックアップの設定だけで安心せず、定期的に検証環境で実際にリストアして「手順書通りに復旧できるか」を確認しておきましょう。',
    preferredWorlds: [6, 11],
  },
  {
    id: 'tip-prod-safeguard',
    category: 'ミス防止・安全運用',
    title: '本番環境と検証環境は視覚的・権限的に分離する',
    body: '本番 DB のプロンプト色を変える、破壊的操作に二段階確認を入れるなど、「うっかり本番で実行する」余地を UI と権限の双方で削りましょう。',
    preferredWorlds: [4, 9, 11],
  },
  {
    id: 'tip-save-before-reset',
    category: 'ミス防止・安全運用',
    title: '履歴を巻き戻す前に退避ブランチを作る',
    body: '誤コミットを修正したり大規模 rebase する前に、バックアップ用ブランチを1本切っておけば最悪の場合でも 1 秒で元の状態へ戻れます。',
    preferredWorlds: [6, 7, 8, 11],
  },
  {
    id: 'tip-feature-flags',
    category: 'ミス防止・安全運用',
    title: '大きな変更は機能フラグで段階リリースする',
    body: 'デプロイとリリース（公開）を切り離し、まず社内ユーザー→10%→100%の順に展開すれば、不具合時も再デプロイなしで即座に切り替えられます。',
    preferredWorlds: [5, 9, 11],
  },
  // 設計・テスト
  {
    id: 'tip-repro-test-first',
    category: '設計・テスト',
    title: 'バグ修正は「再現テスト」を先に書く',
    body: '不具合が起きる条件を自動テストで先に再現（Red）してから修正（Green）すると、同じバグが将来の改修で再発するリスクを恒久的に潰せます。',
    preferredWorlds: [1, 8, 9],
  },
  {
    id: 'tip-small-pr-fast-review',
    category: '設計・テスト',
    title: 'PR は「1目的・最小差分」に分割する',
    body: '500行の巨大PRは見落としやレビュー遅延の元です。リファクタと機能追加を別PRに分けるだけで、バグ検出率と開発スピードの両方が上がります。',
    preferredWorlds: [2, 3, 10],
  },
  {
    id: 'tip-single-source-config',
    category: '設計・テスト',
    title: '設定値とコード・機密情報を分離する',
    body: 'URL やタイムアウト、API キーはコードへ直書きせず環境変数や設定層へ分離すると（12-Factor App）、環境ごとの差し替えやローテーションが安全になります。',
    preferredWorlds: [3, 4, 9],
  },
  {
    id: 'tip-idempotent-ops',
    category: '設計・テスト',
    title: 'バッチ処理やAPIは「べき等性」を意識する',
    body: '通信エラーで同じリクエストやジョブが2回走っても「結果が壊れない・二重課金されない」設計にしておくと、リトライや障害復旧が極めて安全になります。',
    preferredWorlds: [7, 11],
  },
  {
    id: 'tip-explicit-errors',
    category: '設計・テスト',
    title: 'エラーは握りつぶさず原因がわかる文脈で返す',
    body: '空の catch ブロックは不具合を静かに隠してしまいます。どの入力・どの処理で失敗したかが追えるエラーメッセージと適切なステータスを返しましょう。',
    preferredWorlds: [1, 6, 8],
  },
  // チーム開発・Issue
  {
    id: 'tip-issue-4-elements',
    category: 'チーム開発・Issue',
    title: '良いバグ報告には「4点セット」を揃える',
    body: '「①期待動作 ②実際の動作 ③再現手順 ④環境（OS/ブラウザ/版）」が揃った Issue は、調査・修正に着手するまでの時間を劇的に短縮できます。',
    preferredWorlds: [10],
  },
  {
    id: 'tip-assign-early',
    category: 'チーム開発・Issue',
    title: '着手前に Issue をアサインして重複作業を防ぐ',
    body: '「誰もやっていないと思ったら2人が同じ修正をしていた」はチーム開発あるあるです。作業開始を宣言するだけで無駄なコンフリクトを回避できます。',
    preferredWorlds: [5, 10],
  },
  {
    id: 'tip-why-in-comments',
    category: 'チーム開発・Issue',
    title: 'コミットやコメントには「なぜ」を残す',
    body: '「何を変えたか」は diff を見れば分かります。半年後の自分や仲間が本当に知りたいのは「なぜその回避策を選んだのか・何の制約があったか」です。',
    preferredWorlds: [1, 2, 7],
  },
  {
    id: 'tip-kind-code-review',
    category: 'チーム開発・Issue',
    title: 'コードレビューは「人」ではなく「コード」に向ける',
    body: '指摘には「理由・影響・改善案」を添え、必須修正（Must）と提案（IMO/nit）を区別すると、心理的安全性を保ちながら品質を高められます。',
    preferredWorlds: [3, 4, 9],
  },
  {
    id: 'tip-sync-frequently',
    category: 'チーム開発・Issue',
    title: '長期ブランチを避けてこまめに main と同期する',
    body: '何週間も放置したブランチほど大規模コンフリクトに発展します。小さな単位でマージし、毎日 fetch / pull する習慣が競合コストを最小化します。',
    preferredWorlds: [2, 5, 8],
  },
  // セキュリティ・CI/CD
  {
    id: 'tip-rotate-leaked-secret',
    category: 'セキュリティ・CI/CD',
    title: '秘密鍵を一度 Push したら「削除」ではなく「失効・再発行」',
    body: '履歴から消してもボットやクローンに既に漏れている可能性があります。漏洩に気づいたら即座にキーを無効化（ローテーション）するのが鉄則です。',
    preferredWorlds: [3, 4, 9],
  },
  {
    id: 'tip-parameterized-query',
    category: 'セキュリティ・CI/CD',
    title: '外部入力は信頼せず、常にエスケープ・バインドする',
    body: 'SQL はプレースホルダ（?）、DOM は textContent、パス結合はバリデーションを通すなど、「文字列連結で組み立てない」習慣が重大脆弱性を防ぎます。',
    preferredWorlds: [4, 9],
  },
  {
    id: 'tip-automate-checks-ci',
    category: 'セキュリティ・CI/CD',
    title: '人間の注意力に頼るチェックは CI に自動化する',
    body: '型チェック・Lint・ユニットテスト・秘密鍵スキャンを PR ごとに CI で自動実行すれば、レビュー担当者は設計や仕様の議論に集中できます。',
    preferredWorlds: [4, 7, 9],
  },
  {
    id: 'tip-least-privilege',
    category: 'セキュリティ・CI/CD',
    title: '権限とトークンは「最小権限・最短期限」で渡す',
    body: '開発者・CI・本番サービスのそれぞれに必要な最小限の権限だけを付与し、main ブランチ保護と組み合わせて事故の被害半径を最小化します。',
    preferredWorlds: [3, 4, 9],
  },
  {
    id: 'tip-read-before-paste',
    category: 'セキュリティ・CI/CD',
    title: 'コマンドをコピペする前に「対象とオプション」を確認',
    body: '特に --force・-rf・--hard を含むコマンドは、現在ブランチとカレントディレクトリを確認してから Enter を押す1秒の習慣が致命傷を防ぎます。',
    preferredWorlds: [6, 8, 11],
  },
];

let lastPickedTipId: string | null = null;

/** 遷移先のワールド傾向を踏まえつつ、直前と同じものが連続しない開発 Tip を選ぶ */
export function pickTransitionTip(preferredWorldId?: number): DevTip {
  const pool =
    preferredWorldId !== undefined
      ? DEV_TIPS.filter((t) => t.preferredWorlds?.includes(preferredWorldId))
      : [];
  const candidates = (pool.length >= 2 ? pool : DEV_TIPS).filter(
    (t) => t.id !== lastPickedTipId,
  );
  const effective = candidates.length > 0 ? candidates : DEV_TIPS;
  const chosen = effective[Math.floor(Math.random() * effective.length)];
  lastPickedTipId = chosen.id;
  return chosen;
}
