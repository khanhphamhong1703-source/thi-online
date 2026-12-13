const WORD_CHAR = /[\p{L}\p{N}]/u;
const ESCAPABLE = /[\\`*_{}[\]()#+\-.!~>$]/;

function isWordChar(char) {
  return Boolean(char) && WORD_CHAR.test(char);
}

function findClosing(text, from, token) {
  let index = text.indexOf(token, from);
  while (index !== -1) {
    if (text[index - 1] !== '\\') return index;
    index = text.indexOf(token, index + token.length);
  }
  return -1;
}

function mergeTextNodes(nodes) {
  const merged = [];
  for (const node of nodes) {
    const last = merged[merged.length - 1];
    if (node.type === 'text') {
      if (!node.value) continue;
      if (last && last.type === 'text') {
        last.value += node.value;
        continue;
      }
    }
    merged.push(node);
  }
  return merged;
}

function splitTableRow(line) {
  let text = String(line).trim();
  if (text.startsWith('|')) text = text.slice(1);
  if (text.endsWith('|') && text[text.length - 2] !== '\\') text = text.slice(0, -1);

  const cells = [];
  let buffer = '';
  let inCode = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (char === '\\' && text[index + 1] === '|') {
      buffer += '|';
      index += 1;
      continue;
    }
    if (char === '`') inCode = !inCode;
    if (char === '|' && !inCode) {
      cells.push(buffer.trim());
      buffer = '';
      continue;
    }
    buffer += char;
  }
  cells.push(buffer.trim());
  return cells;
}

function parseTableAlignments(delimiterCells) {
  return delimiterCells.map((cell) => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return null;
  });
}

function matchTable(lines, start) {
  const headerLine = lines[start];
  if (!headerLine || !headerLine.includes('|')) return null;

  const delimiterLine = lines[start + 1];
  if (!delimiterLine || !delimiterLine.includes('|')) return null;

  const headerCells = splitTableRow(headerLine);
  const delimiterCells = splitTableRow(delimiterLine);
  if (!headerCells.length || headerCells.length !== delimiterCells.length) return null;
  if (!delimiterCells.every((cell) => /^:?-+:?$/.test(cell))) return null;

  const rows = [];
  let index = start + 2;
  while (index < lines.length) {
    const line = lines[index];
    if (!line.trim() || !line.includes('|') || /^\s*`{3,}/.test(line)) break;
    const cells = splitTableRow(line);
    rows.push(
      Array.from({ length: headerCells.length }, (_, cellIndex) =>
        parseInline(cells[cellIndex] || '')
      )
    );
    index += 1;
  }

  return {
    node: {
      type: 'table',
      align: parseTableAlignments(delimiterCells),
      header: headerCells.map((cell) => parseInline(cell)),
      rows,
    },
    nextIndex: index,
  };
}

function parseInline(text, depth = 0) {
  const nodes = [];
  let buffer = '';
  let index = 0;

  const flush = () => {
    if (buffer) {
      nodes.push({ type: 'text', value: buffer });
      buffer = '';
    }
  };

  while (index < text.length) {
    const char = text[index];

    if (char === '`') {
      const end = text.indexOf('`', index + 1);
      if (end > index + 1) {
        flush();
        nodes.push({ type: 'code', value: text.slice(index + 1, end) });
        index = end + 1;
        continue;
      }
    }

    if (text.startsWith('\\(', index)) {
      const end = text.indexOf('\\)', index + 2);
      if (end !== -1 && end > index + 2) {
        flush();
        nodes.push({
          type: 'math',
          raw: text.slice(index, end + 2),
          expression: text.slice(index + 2, end),
          displayMode: false,
        });
        index = end + 2;
        continue;
      }
    }

    if (text.startsWith('\\[', index)) {
      const end = text.indexOf('\\]', index + 2);
      if (end !== -1 && end > index + 2) {
        flush();
        nodes.push({
          type: 'math',
          raw: text.slice(index, end + 2),
          expression: text.slice(index + 2, end),
          displayMode: true,
        });
        index = end + 2;
        continue;
      }
    }

    if (text.startsWith('$$', index)) {
      const end = text.indexOf('$$', index + 2);
      if (end !== -1 && end > index + 2) {
        flush();
        nodes.push({
          type: 'math',
          raw: text.slice(index, end + 2),
          expression: text.slice(index + 2, end),
          displayMode: true,
        });
        index = end + 2;
        continue;
      }
    }

    if (char === '$') {
      const end = text.indexOf('$', index + 1);
      if (end > index + 1) {
        flush();
        nodes.push({
          type: 'math',
          raw: text.slice(index, end + 1),
          expression: text.slice(index + 1, end),
          displayMode: false,
        });
        index = end + 1;
        continue;
      }
    }

    if (depth < 8 && text.startsWith('**', index)) {
      const end = findClosing(text, index + 2, '**');
      if (end > index + 2) {
        flush();
        nodes.push({ type: 'strong', children: parseInline(text.slice(index + 2, end), depth + 1) });
        index = end + 2;
        continue;
      }
    }

    if (depth < 8 && text.startsWith('__', index) && !isWordChar(text[index - 1])) {
      const end = findClosing(text, index + 2, '__');
      if (end > index + 2 && !isWordChar(text[end + 2])) {
        flush();
        nodes.push({ type: 'strong', children: parseInline(text.slice(index + 2, end), depth + 1) });
        index = end + 2;
        continue;
      }
    }

    if (depth < 8 && text.startsWith('~~', index)) {
      const end = findClosing(text, index + 2, '~~');
      if (end > index + 2) {
        flush();
        nodes.push({ type: 'del', children: parseInline(text.slice(index + 2, end), depth + 1) });
        index = end + 2;
        continue;
      }
    }

    if (depth < 8 && char === '*' && !text.startsWith('**', index)) {
      const end = findClosing(text, index + 1, '*');
      if (
        end > index + 1 &&
        !/\s/.test(text[index + 1]) &&
        !/\s/.test(text[end - 1]) &&
        !text.startsWith('**', end)
      ) {
        flush();
        nodes.push({ type: 'em', children: parseInline(text.slice(index + 1, end), depth + 1) });
        index = end + 1;
        continue;
      }
    }

    if (
      depth < 8 &&
      char === '_' &&
      !text.startsWith('__', index) &&
      !isWordChar(text[index - 1])
    ) {
      const end = findClosing(text, index + 1, '_');
      if (
        end > index + 1 &&
        !isWordChar(text[end + 1]) &&
        !/\s/.test(text[index + 1]) &&
        !/\s/.test(text[end - 1])
      ) {
        flush();
        nodes.push({ type: 'em', children: parseInline(text.slice(index + 1, end), depth + 1) });
        index = end + 1;
        continue;
      }
    }

    if (char === '\\' && ESCAPABLE.test(text[index + 1] || '')) {
      buffer += text[index + 1];
      index += 2;
      continue;
    }

    buffer += char;
    index += 1;
  }

  flush();
  return mergeTextNodes(nodes);
}

function addInlineNodes(target, text) {
  if (!text) return;
  target.push(...parseInline(text));
}

export function tokenizeRichText(value) {
  const text = String(value ?? '');
  const nodes = [];
  const lines = text.split('\n');
  let inlineBuffer = [];
  let codeBuffer = null;
  let codeLang = '';

  const flushInline = () => {
    if (!inlineBuffer.length) return;
    addInlineNodes(nodes, inlineBuffer.join('\n'));
    inlineBuffer = [];
  };

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];

    if (codeBuffer !== null) {
      if (/^\s*`{3,}\s*$/.test(line)) {
        nodes.push({ type: 'codeblock', lang: codeLang, value: codeBuffer.join('\n') });
        codeBuffer = null;
        codeLang = '';
      } else {
        codeBuffer.push(line);
      }
      continue;
    }

    const fence = line.match(/^\s*`{3,}(.*)$/);
    if (fence) {
      flushInline();
      codeBuffer = [];
      codeLang = fence[1].trim();
      continue;
    }

    const table = matchTable(lines, lineIndex);
    if (table) {
      flushInline();
      nodes.push(table.node);
      lineIndex = table.nextIndex - 1;
      continue;
    }

    inlineBuffer.push(line);
  }

  if (codeBuffer !== null) {
    nodes.push({ type: 'codeblock', lang: codeLang, value: codeBuffer.join('\n') });
  }
  flushInline();

  return mergeTextNodes(nodes);
}
