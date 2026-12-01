import React from 'react';

interface SafeMarkdownProps {
  content: string;
  className?: string;
}

const SAFE_URL_PROTOCOLS = new Set(['http:', 'https:']);

function sanitizeUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    return SAFE_URL_PROTOCOLS.has(parsed.protocol) ? parsed.href : null;
  } catch {
    return null;
  }
}

/**
 * Pure React inline token parser for bold, italic, inline code, and safe links.
 * Never uses dangerouslySetInnerHTML or injects raw HTML.
 */
function renderInlineTokens(text: string, keyPrefix: string): React.ReactNode[] {
  const tokenRegex = /(\[([^\]]+)\]\(([^)]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|\*([^*]+)\*)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }

    if (match[2] && match[3]) {
      const safeHref = sanitizeUrl(match[3]);
      if (safeHref) {
        nodes.push(
          <a
            key={`${keyPrefix}-link-${idx++}`}
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary-700 hover:text-primary-800 underline underline-offset-2 font-medium break-words"
          >
            {match[2]}
          </a>
        );
      } else {
        nodes.push(match[2]);
      }
    } else if (match[4]) {
      nodes.push(
        <code
          key={`${keyPrefix}-code-${idx++}`}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-slate-900/5 text-slate-900 font-mono text-[0.85em] border border-slate-200/80"
        >
          {match[4]}
        </code>
      );
    } else if (match[5]) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${idx++}`} className="font-semibold text-slate-900">
          {match[5]}
        </strong>
      );
    } else if (match[6]) {
      nodes.push(
        <em key={`${keyPrefix}-i-${idx++}`} className="italic">
          {match[6]}
        </em>
      );
    }

    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [text];
}

/**
 * Secure, zero-HTML Markdown renderer for SafeStack vulnerability advisories and AI explanations.
 */
export const SafeMarkdown: React.FC<SafeMarkdownProps> = ({ content, className = '' }) => {
  if (!content) return null;

  const lines = content.split(/\r?\n/);
  const elements: React.ReactNode[] = [];
  let listItems: { ordered: boolean; text: string }[] = [];
  let listKey = 0;

  const flushList = () => {
    if (listItems.length === 0) return;
    const isOrdered = listItems[0].ordered;
    const Tag = isOrdered ? 'ol' : 'ul';
    elements.push(
      <Tag
        key={`list-${listKey++}`}
        className={`${isOrdered ? 'list-decimal' : 'list-disc'} pl-5 space-y-1.5 text-sm leading-relaxed`}
      >
        {listItems.map((item, i) => (
          <li key={i} className="text-slate-700">
            {renderInlineTokens(item.text, `li-${listKey}-${i}`)}
          </li>
        ))}
      </Tag>
    );
    listItems = [];
  };

  lines.forEach((rawLine, idx) => {
    const trimmed = rawLine.trim();

    if (!trimmed) {
      flushList();
      return;
    }

    const orderedMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (orderedMatch) {
      if (listItems.length > 0 && !listItems[0].ordered) flushList();
      listItems.push({ ordered: true, text: orderedMatch[1] });
      return;
    }

    const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/);
    if (bulletMatch) {
      if (listItems.length > 0 && listItems[0].ordered) flushList();
      listItems.push({ ordered: false, text: bulletMatch[1] });
      return;
    }

    flushList();

    if (trimmed.startsWith('>')) {
      const cleanQuote = trimmed.replace(/^>\s*(\[![A-Z]+\])?\s*/i, '');
      if (!cleanQuote) return;
      elements.push(
        <blockquote
          key={`q-${idx}`}
          className="border-l-4 border-primary-400 bg-primary-50/60 px-3 py-2 rounded-r-lg text-xs text-slate-700"
        >
          {renderInlineTokens(cleanQuote, `q-${idx}`)}
        </blockquote>
      );
      return;
    }

    const headingMatch = trimmed.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      elements.push(
        <h4 key={`h-${idx}`} className="text-sm font-bold text-slate-900 pt-1">
          {renderInlineTokens(headingMatch[1], `h-${idx}`)}
        </h4>
      );
      return;
    }

    elements.push(
      <p key={`p-${idx}`} className="text-sm text-slate-700 leading-relaxed">
        {renderInlineTokens(trimmed, `p-${idx}`)}
      </p>
    );
  });

  flushList();

  return <div className={`space-y-2 ${className}`}>{elements}</div>;
};

export default SafeMarkdown;
