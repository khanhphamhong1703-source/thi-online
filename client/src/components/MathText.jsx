import { useEffect, useMemo, useRef, useState } from 'react';
import { tokenizeRichText } from '../utils/richText';

const renderedCache = new Map();
let katexPromise = null;

const TABLE_ALIGNMENTS = { left: 'text-left', center: 'text-center', right: 'text-right' };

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

function renderNodes(nodes, katex) {
  return nodes.map((node, index) => {
    switch (node.type) {
      case 'strong':
        return (
          <strong key={index} className="font-semibold">
            {renderNodes(node.children, katex)}
          </strong>
        );
      case 'em':
        return <em key={index}>{renderNodes(node.children, katex)}</em>;
      case 'del':
        return (
          <del key={index} className="text-slate-500">
            {renderNodes(node.children, katex)}
          </del>
        );
      case 'code':
        return (
          <code
            key={index}
            className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.9em] text-slate-800"
          >
            {node.value}
          </code>
        );
      case 'codeblock':
        return (
          <span
            key={index}
            className="my-2 block overflow-x-auto rounded-lg bg-slate-900 px-3 py-2 text-left font-mono text-[13px] leading-6 text-slate-100"
          >
            <code className="whitespace-pre">{node.value}</code>
          </span>
        );
      case 'table': {
        const columns = node.header.length;
        const gridTemplateColumns = `repeat(${columns}, minmax(0, 1fr))`;
        return (
          <span
            key={index}
            role="table"
            className="my-3 block overflow-x-auto rounded-lg border border-slate-200"
          >
            <span role="rowgroup" className="block min-w-full">
              <span
                role="row"
                className="grid bg-slate-50"
                style={{ gridTemplateColumns }}
              >
                {node.header.map((cell, cellIndex) => (
                  <span
                    key={cellIndex}
                    role="columnheader"
                    className={`border-b border-slate-200 px-3 py-2 text-sm font-semibold text-slate-900 ${
                      TABLE_ALIGNMENTS[node.align[cellIndex]] || 'text-left'
                    }`}
                  >
                    <span className="block whitespace-normal break-words">
                      {renderNodes(cell, katex)}
                    </span>
                  </span>
                ))}
              </span>
              {node.rows.map((row, rowIndex) => (
                <span
                  key={rowIndex}
                  role="row"
                  className="grid border-t border-slate-100"
                  style={{ gridTemplateColumns }}
                >
                  {row.map((cell, cellIndex) => (
                    <span
                      key={cellIndex}
                      role="cell"
                      className={`px-3 py-2 text-sm text-slate-700 ${
                        TABLE_ALIGNMENTS[node.align[cellIndex]] || 'text-left'
                      }`}
                    >
                      <span className="block whitespace-normal break-words">
                        {renderNodes(cell, katex)}
                      </span>
                    </span>
                  ))}
                </span>
              ))}
            </span>
          </span>
        );
      }
      case 'math': {
        const html = katex
          ? renderMath(katex, node.expression, node.displayMode)
          : null;
        if (!html) return <span key={index}>{node.raw}</span>;
        return (
          <span
            key={index}
            className={node.displayMode ? 'my-2 block overflow-x-auto' : undefined}
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      }
      default:
        return node.value;
    }
  });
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

  const nodes = useMemo(() => tokenizeRichText(text), [text]);

  return (
    <span className={`whitespace-pre-wrap break-words ${className}`.trim()}>
      {renderNodes(nodes, katex)}
    </span>
  );
}
