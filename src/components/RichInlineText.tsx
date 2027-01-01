import type { ReactNode } from 'react';

interface RichInlineTextProps {
  text: string;
}

/**
 * テキスト内のインラインコード（`...`）および強調（**...**）を
 * GitHubダークテーマ準拠のスタイル要素へ安全に変換して描画するコンポーネント。
 */
export function RichInlineText({ text }: RichInlineTextProps) {
  // バッククォートまたは **強調** のトークンへ分割する
  const pattern = /(`[^`]+`|\*\*[^*]+\*\*)/g;
  const parts = text.split(pattern);

  const nodes: ReactNode[] = parts.map((part, idx) => {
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
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-[#e6edf3]">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });

  return <>{nodes}</>;
}
