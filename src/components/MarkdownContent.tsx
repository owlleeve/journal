import { Fragment } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AuthenticatedImage } from '@/components/AuthenticatedImage';

export type TextAlignment = 'left' | 'center' | 'right' | 'justify';

interface MarkdownSegment {
  align: TextAlignment | null;
  body: string;
}

const ALIGN_BLOCK_REGEX = /^:::(left|center|right|justify)\s*\r?\n([\s\S]*?)\r?\n:::\s*$/gm;

function parseAlignedSegments(markdown: string): MarkdownSegment[] {
  const segments: MarkdownSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  ALIGN_BLOCK_REGEX.lastIndex = 0;
  while ((match = ALIGN_BLOCK_REGEX.exec(markdown)) !== null) {
    if (match.index > lastIndex) {
      const before = markdown.slice(lastIndex, match.index);
      if (before.trim()) {
        segments.push({ align: null, body: before });
      }
    }
    segments.push({
      align: match[1] as TextAlignment,
      body: match[2],
    });
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < markdown.length) {
    const rest = markdown.slice(lastIndex);
    if (rest.trim() || segments.length === 0) {
      segments.push({ align: null, body: rest });
    }
  }

  return segments;
}

interface MarkdownContentProps {
  content: string;
}

export function MarkdownContent({ content }: MarkdownContentProps) {
  const segments = parseAlignedSegments(content);

  return (
    <>
      {segments.map((seg, idx) => {
        const rendered = (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={{
              img: ({ src, alt }) => <AuthenticatedImage src={src} alt={alt || ''} />,
            }}
          >
            {seg.body}
          </ReactMarkdown>
        );

        if (!seg.align) {
          return <Fragment key={idx}>{rendered}</Fragment>;
        }

        return (
          <div key={idx} className={`prose-align prose-align--${seg.align}`}>
            {rendered}
          </div>
        );
      })}
    </>
  );
}
