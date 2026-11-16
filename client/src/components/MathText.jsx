import { useEffect, useMemo, useRef, useState } from 'react';

const MATH_SEGMENT_PATTERN =
  /(\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$\$[\s\S]+?\$\$|\$[^\s$](?:[^$]*?[^\s$])?\$)/g;

const renderedCache = new Map();
let katexPromise = null;

function hasMath(value) {
  const text = String(value ?? '');
  return text.includes('$') || text.includes('\\(') || text.includes('\\[');
}

function loadKatex() {
  if (!katexPromise) {
    katexPromise = Promise.all([
      import('katex'),
      import('katex/dist/katex.min.css'),
    ])
      .then(([katexModule]) => katexModule.default || katexModule)
      .catch((error) => {
        katexPromise = null;
        throw error;
      });
  }
  return katexPromise;
}

function unwrapSegment(raw) {
  if (raw.startsWith('$$')) return { expression: raw.slice(2, -2), displayMode: true };
  if (raw.startsWith('\\[')) return { expression: raw.slice(2, -2), displayMode: true };
  if (raw.startsWith('\\(')) return { expression: raw.slice(2, -2), displayMode: false };
  return { expression: raw.slice(1, -1), displayMode: false };
}

function renderMath(katex, expression, displayMode) {
  const cacheKey = `${displayMode ? 'd' : 'i'}:${expression}`;
  const cached = renderedCache.get(cacheKey);
  if (cached) return cached;

  let html = null;
  try {
    html = katex.renderToString(expression, {
      displayMode,
      throwOnError: false,
      strict: false,
      trust: false,
    });
  } catch {
    html = null;
  }
  if (renderedCache.size > 500) renderedCache.clear();
  renderedCache.set(cacheKey, html);
  return html;
}

function splitSegments(text) {
  const segments = [];
  let cursor = 0;
  for (const match of text.matchAll(MATH_SEGMENT_PATTERN)) {
    if (match.index > cursor) {
      segments.push({ type: 'text', content: text.slice(cursor, match.index) });
    }
    segments.push({ type: 'math', raw: match[0], ...unwrapSegment(match[0]) });
    cursor = match.index + match[0].length;
  }
  if (cursor < text.length) {
    segments.push({ type: 'text', content: text.slice(cursor) });
  }
  return segments;
}

export default function MathText({ value, className = '' }) {
  const text = String(value ?? '');
  const needsMath = hasMath(text);
  const [katex, setKatex] = useState(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!needsMath || katex) return;
    loadKatex()
      .then((module) => {
        if (mountedRef.current) setKatex(module);
      })
      .catch(() => {});
  }, [needsMath, katex]);

  const parts = useMemo(() => {
    if (!needsMath) return [{ type: 'text', content: text }];
    return splitSegments(text).map((segment) => {
      if (segment.type !== 'math' || !katex) return segment;
      const html = renderMath(katex, segment.expression, segment.displayMode);
      return html ? { ...segment, html } : segment;
    });
  }, [text, needsMath, katex]);

  return (
    <span className={className}>
      {parts.map((part, index) =>
        part.type === 'math' && part.html ? (
          <span
            key={index}
            className={part.displayMode ? 'my-2 block overflow-x-auto' : undefined}
            dangerouslySetInnerHTML={{ __html: part.html }}
          />
        ) : (
          <span key={index}>{part.type === 'math' ? part.expression : part.content}</span>
        )
      )}
    </span>
  );
}
