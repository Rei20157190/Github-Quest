import type { ReactNode } from 'react';

interface RichInlineTextProps {
  text: string;
}

/**
 * テキスト内のインラインコード（`...`）および強調（**...**）を
 * GitHubダークテーマ準拠のスタイル要素へ安全に変換して描画するコンポーネント。
 * **`code`** のようなネスト記法にも対応する。
 */
export function RichInlineText({ text }: RichInlineTextProps) {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  const parts = text.split(pattern);

  const nodes: ReactNode[] = parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#e6edf3]">
          <RichInlineText text={part.slice(2, -2)} />
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="mx-0.5 rounded border border-[#30363d] bg-[#0d1117] px-1.5 py-0.2 font-mono text-[11px] text-[#79c0ff]"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });

  return <>{nodes}</>;
}
