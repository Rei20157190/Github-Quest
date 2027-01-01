/**
 * .gitignore パターンの簡易マッチャー。
 * コメント行（#）・ワイルドカード（* / ** / ?）・ディレクトリ（dir/）・否定パターン（!file）に対応する。
 */

interface IgnoreRule {
  negated: boolean;
  dirOnly: boolean;
  regex: RegExp;
}

/** glob 文字列を安全に正規表現ボディへ変換する */
function globPatternToRegexBody(pattern: string): string {
  return pattern
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '___DOUBLE_STAR___')
    .replace(/\*/g, '[^/]*')
    .replace(/\?/g, '[^/]')
    .replace(/___DOUBLE_STAR___/g, '.*');
}

/** .gitignore テキストからルール配列をパースする */
export function parseGitignore(content: string | undefined): IgnoreRule[] {
  if (!content) return [];
  const rules: IgnoreRule[] = [];

  for (const rawLine of content.replace(/\r\n/g, '\n').split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;

    let pattern = trimmed;
    let negated = false;
    if (pattern.startsWith('!')) {
      negated = true;
      pattern = pattern.slice(1).trim();
    }
    if (!pattern) continue;

    let dirOnly = false;
    if (pattern.endsWith('/')) {
      dirOnly = true;
      pattern = pattern.slice(0, -1);
    }

    const anchored = pattern.startsWith('/');
    if (anchored) {
      pattern = pattern.slice(1);
    }

    const body = globPatternToRegexBody(pattern);
    // パス区切りを含まないパターン（例: *.log, .env, dist/）は任意階層・ファイル名に一致
    const prefix = !anchored && !pattern.includes('/') ? '(?:.*/)?' : '';
    const regex = dirOnly
      ? new RegExp(`^${prefix}${body}(?:/.*)?$`)
      : new RegExp(`^${prefix}${body}$`);

    rules.push({ negated, dirOnly, regex });
  }

  return rules;
}

/** 指定パスが .gitignore により無視されるべきか判定する */
export function isPathIgnored(filePath: string, gitignoreContent: string | undefined): boolean {
  if (!gitignoreContent || filePath === '.gitignore') return false;
  const normalized = filePath.replace(/^\/+/, '');
  const rules = parseGitignore(gitignoreContent);
  let ignored = false;
  for (const rule of rules) {
    if (rule.regex.test(normalized)) {
      ignored = !rule.negated;
    }
  }
  return ignored;
}
