const ExcelJS = require('exceljs');
const ApiError = require('../../utils/ApiError');
const { isValidShortAnswer } = require('./exam.grading');
const { bankItemSchema } = require('./exam.validation');
const { fingerprint } = require('./bank.utils');

const MAX_IMPORT_ROWS = 2000;
const OPTION_LETTERS = ['A', 'B', 'C', 'D'];
const SECTION_ORDER = { I: 0, II: 1, III: 2 };
const IMAGE_PATTERN = /^\/api\/uploads\/questions\/[a-f0-9]{32}\.(?:jpg|png|webp)$/;

const HEADER_ALIASES = {
  section: ['phan', 'phan thi', 'dang cau', 'loai cau'],
  level: ['muc do', 'do kho'],
  topic: ['nhom', 'nhom cau hoi', 'chu de', 'topic'],
  content: ['noi dung', 'noi dung cau hoi', 'cau hoi'],
  optionA: ['dap an a'],
  optionB: ['dap an b'],
  optionC: ['dap an c'],
  optionD: ['dap an d'],
  statementA: ['y a', 'y 1'],
  statementB: ['y b', 'y 2'],
  statementC: ['y c', 'y 3'],
  statementD: ['y d', 'y 4'],
  optionAnswer: ['dap an dung'],
  trueFalseAnswer: ['dap an d s', 'dap an dung sai', 'dap an ds'],
  shortAnswer: ['dap an ngan', 'dap an tra loi ngan'],
  answer: ['dap an'],
  active: ['dang dung', 'su dung', 'kich hoat', 'active'],
  imageUrl: ['anh', 'anh minh hoa', 'image', 'image url'],
};

const TRUE_TOKENS = ['d', 'dung', 'true', 't', '1'];
const FALSE_TOKENS = ['s', 'sai', 'false', 'f', '0'];

function normalizeKey(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cellToText(cell) {
  const value = cell?.value;
  if (value === null || value === undefined) return '';
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'object') {
    if (Array.isArray(value.richText)) {
      return value.richText.map((item) => item.text || '').join('');
    }
    if (value.text !== undefined) return String(value.text);
    if (value.result !== undefined) return String(value.result);
    if (value.hyperlink !== undefined) return String(value.hyperlink);
    if (value.error) return '';
  }
  return String(value);
}

function textValue(cell) {
  return cellToText(cell).replace(/\r\n?/g, '\n').trim();
}

function findHeader(sheet) {
  let best = null;
  const limit = Math.min(5, sheet.rowCount);
  for (let rowNumber = 1; rowNumber <= limit; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const indexes = {};
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const header = normalizeKey(cellToText(cell));
      if (!header) return;
      for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
        if (!indexes[field] && aliases.includes(header)) indexes[field] = colNumber;
      }
    });
    const score = Object.keys(indexes).length;
    if (indexes.content && (!best || score > best.score)) {
      best = { rowNumber, indexes, score };
    }
  }
  return best;
}

function parseSection(value) {
  const key = normalizeKey(value);
  if (!key) return 'I';
  if (key === 'iii' || key === '3' || key.startsWith('phan iii') || key.includes('tra loi ngan')) {
    return 'III';
  }
  if (key === 'ii' || key === '2' || key.startsWith('phan ii') || key.includes('dung sai')) {
    return 'II';
  }
  if (key === 'i' || key === '1' || key.startsWith('phan i') || key.includes('trac nghiem')) {
    return 'I';
  }
  return null;
}

function parseLevel(value) {
  const key = normalizeKey(value);
  if (!key) return 'NB';
  if (key === 'nb' || key === 'nhan biet') return 'NB';
  if (key === 'th' || key === 'thong hieu') return 'TH';
  if (key === 'vd' || key === 'van dung') return 'VD';
  if (key === 'vdc' || key === 'van dung cao') return 'VDC';
  return null;
}

function parseActive(value) {
  const key = normalizeKey(value);
  if (!key) return true;
  if (
    FALSE_TOKENS.includes(key) ||
    key === 'khong' ||
    key === 'khong dung' ||
    key === 'tam ngung' ||
    key === 'tat'
  ) {
    return false;
  }
  return true;
}

function parseTrueFalse(value) {
  const tokens = String(value || '')
    .split(/[,;|/\s]+/)
    .map((token) => normalizeKey(token))
    .filter(Boolean);
  if (tokens.length !== 4) return null;
  const answers = tokens.map((token) => {
    if (TRUE_TOKENS.includes(token)) return true;
    if (FALSE_TOKENS.includes(token)) return false;
    return null;
  });
  return answers.every((answer) => typeof answer === 'boolean') ? answers : null;
}

function parseImageUrl(value) {
  const text = String(value || '').trim();
  if (!text) return { value: '' };
  let path = text;
  if (/^https?:\/\//i.test(text)) {
    try {
      path = new URL(text).pathname;
    } catch {
      return { error: 'Đường dẫn ảnh không hợp lệ' };
    }
  }
  return IMAGE_PATTERN.test(path)
    ? { value: path }
    : { error: 'Đường dẫn ảnh không hợp lệ' };
}

function answerIndex(value, options) {
  const key = normalizeKey(value);
  if (!key) return null;
  if (OPTION_LETTERS.includes(key.toUpperCase())) {
    return OPTION_LETTERS.indexOf(key.toUpperCase());
  }
  const target = normalizeKey(value);
  const index = options.findIndex((option) => normalizeKey(option) === target);
  return index >= 0 ? index : null;
}

function readRow(row, indexes) {
  const read = (field) => (indexes[field] ? textValue(row.getCell(indexes[field])) : '');
  return {
    section: read('section'),
    level: read('level'),
    topic: read('topic'),
    content: read('content'),
    optionA: read('optionA'),
    optionB: read('optionB'),
    optionC: read('optionC'),
    optionD: read('optionD'),
    statementA: read('statementA'),
    statementB: read('statementB'),
    statementC: read('statementC'),
    statementD: read('statementD'),
    optionAnswer: read('optionAnswer'),
    trueFalseAnswer: read('trueFalseAnswer'),
    shortAnswer: read('shortAnswer'),
    answer: read('answer'),
    active: read('active'),
    imageUrl: read('imageUrl'),
  };
}

function buildItem(raw) {
  const errors = [];
  const content = String(raw.content || '').trim();
  const section = parseSection(raw.section);
  if (!section) errors.push('Phần phải là I, II hoặc III');
  if (!content) errors.push('Thiếu nội dung câu hỏi');

  const level = parseLevel(raw.level);
  if (!level) errors.push('Mức độ phải là NB, TH, VD hoặc VDC');

  const image = parseImageUrl(raw.imageUrl);
  if (image.error) errors.push(image.error);

  const body = {
    section: section || 'I',
    content,
    points: 1,
    imageUrl: image.value || '',
  };

  if (!section) {
    return { errors, item: null };
  }

  if (section === 'I') {
    const options = [raw.optionA, raw.optionB, raw.optionC, raw.optionD].map((value) =>
      String(value || '').trim()
    );
    body.options = options;
    const correct = answerIndex(raw.optionAnswer || raw.answer, options);
    if (correct === null) {
      errors.push('Đáp án đúng phải là A, B, C hoặc D');
    }
    body.correctOption = correct ?? 0;
  } else if (section === 'II') {
    const answers = parseTrueFalse(raw.trueFalseAnswer || raw.answer);
    if (!answers) errors.push('Đáp án Đúng/Sai phải gồm 4 giá trị Đ hoặc S');
    body.statements = [raw.statementA, raw.statementB, raw.statementC, raw.statementD].map(
      (value, index) => ({
        content: String(value || '').trim(),
        correct: answers ? answers[index] : false,
      })
    );
  } else {
    const answer = String(raw.shortAnswer || raw.answer || '').trim();
    body.correctText = answer;
    if (!isValidShortAnswer(answer)) {
      errors.push('Đáp án ngắn phải là 1–4 ký tự số, dấu phẩy hoặc dấu trừ');
    }
  }

  const parsed = bankItemSchema.safeParse({
    level: level || 'NB',
    topic: raw.topic || '',
    active: parseActive(raw.active),
    body,
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const message = issue.message || 'Dữ liệu không hợp lệ';
      if (!errors.includes(message)) errors.push(message);
    }
  }

  return { errors: [...new Set(errors)], item: parsed.success ? parsed.data : null };
}

function readMetadata(sheet) {
  const meta = {};
  if (!sheet) return meta;
  const limit = Math.min(20, sheet.rowCount);
  for (let rowNumber = 1; rowNumber <= limit; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const label = normalizeKey(cellToText(row.getCell(1)));
    const value = textValue(row.getCell(2));
    if (!value) continue;
    if (label === 'ten ngan hang') meta.name = value;
    if (label === 'mon hoc') meta.subject = value;
  }
  return meta;
}

async function parseBankWorkbook(buffer) {
  if (!buffer || buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
    throw new ApiError(400, 'File tải lên không phải là file Excel .xlsx hợp lệ');
  }

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new ApiError(400, 'Không đọc được file Excel. Vui lòng dùng file .xlsx hợp lệ.');
  }

  let sheet = null;
  let header = null;
  for (const candidate of workbook.worksheets) {
    const found = findHeader(candidate);
    if (found) {
      sheet = candidate;
      header = found;
      break;
    }
  }

  if (!sheet || !header) {
    throw new ApiError(
      400,
      'Không tìm thấy bảng câu hỏi. File cần có dòng tiêu đề với cột “Nội dung”.'
    );
  }

  const metaSheet =
    workbook.worksheets.find((candidate) => normalizeKey(candidate.name) === 'ngan hang') || null;
  const meta = readMetadata(metaSheet);

  const items = [];
  const errors = [];
  const duplicates = [];
  const seen = new Set();
  let total = 0;

  for (let rowNumber = header.rowNumber + 1; rowNumber <= sheet.rowCount; rowNumber += 1) {
    const row = sheet.getRow(rowNumber);
    const raw = readRow(row, header.indexes);
    const isEmpty = Object.values(raw).every((value) => !String(value || '').trim());
    if (isEmpty) continue;

    total += 1;
    if (total > MAX_IMPORT_ROWS) {
      throw new ApiError(400, `File import tối đa ${MAX_IMPORT_ROWS} dòng câu hỏi`);
    }

    const { errors: rowErrors, item } = buildItem(raw);
    if (rowErrors.length || !item) {
      errors.push({
        rowNumber,
        content: raw.content.slice(0, 160),
        errors: rowErrors.length ? rowErrors : ['Dữ liệu câu hỏi không hợp lệ'],
      });
      continue;
    }

    const key = fingerprint(item.body);
    if (seen.has(key)) {
      duplicates.push({ rowNumber, content: item.body.content.slice(0, 160) });
      continue;
    }
    seen.add(key);
    items.push({ rowNumber, ...item });
  }

  return {
    name: meta.name || '',
    subject: meta.subject || '',
    items,
    errors,
    duplicates,
    summary: {
      total,
      valid: items.length,
      invalid: errors.length,
      duplicates: duplicates.length,
    },
  };
}

function trueFalseLabel(statements = []) {
  return statements.map((item) => (item.correct ? 'Đ' : 'S')).join(', ');
}

async function buildBankWorkbook(bank) {
  const items = [...(bank.items || [])].sort(
    (first, second) =>
      (SECTION_ORDER[first.body?.section] ?? 9) - (SECTION_ORDER[second.body?.section] ?? 9) ||
      new Date(first.createdAt).getTime() - new Date(second.createdAt).getTime()
  );

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'ViExam';
  workbook.created = new Date();

  const info = workbook.addWorksheet('Ngân hàng');
  info.columns = [
    { width: 24 },
    { width: 52 },
  ];
  const infoRows = [
    ['Tên ngân hàng', bank.name],
    ['Môn học', bank.subject],
    ['Số câu hỏi', items.length],
    ['Ngày xuất', new Date().toLocaleDateString('vi-VN')],
  ];
  infoRows.forEach(([label, value], index) => {
    const row = info.addRow([label, value]);
    row.getCell(1).font = { bold: true };
    if (index === 0) row.font = { bold: false };
  });
  info.getCell('A1').font = { bold: true, size: 12, color: { argb: 'FF1D4ED8' } };
  info.getCell('B1').font = { bold: true, size: 12 };

  const sheet = workbook.addWorksheet('Câu hỏi');
  sheet.columns = [
    { header: 'STT', key: 'index', width: 6 },
    { header: 'Phần', key: 'section', width: 9 },
    { header: 'Mức độ', key: 'level', width: 10 },
    { header: 'Nhóm', key: 'topic', width: 18 },
    { header: 'Nội dung', key: 'content', width: 60 },
    { header: 'Đáp án A', key: 'optionA', width: 28 },
    { header: 'Đáp án B', key: 'optionB', width: 28 },
    { header: 'Đáp án C', key: 'optionC', width: 28 },
    { header: 'Đáp án D', key: 'optionD', width: 28 },
    { header: 'Ý a', key: 'statementA', width: 28 },
    { header: 'Ý b', key: 'statementB', width: 28 },
    { header: 'Ý c', key: 'statementC', width: 28 },
    { header: 'Ý d', key: 'statementD', width: 28 },
    { header: 'Đáp án đúng', key: 'optionAnswer', width: 14 },
    { header: 'Đáp án Đ/S', key: 'trueFalseAnswer', width: 16 },
    { header: 'Đáp án ngắn', key: 'shortAnswer', width: 14 },
    { header: 'Đang dùng', key: 'active', width: 11 },
    { header: 'Ảnh', key: 'imageUrl', width: 40 },
  ];

  items.forEach((item, index) => {
    const body = item.body || {};
    const isChoice = body.section === 'I';
    const isTrueFalse = body.section === 'II';
    const row = sheet.addRow({
      index: index + 1,
      section: body.section || 'I',
      level: item.level,
      topic: item.topic || '',
      content: body.content || '',
      optionA: isChoice ? body.options?.[0] || '' : '',
      optionB: isChoice ? body.options?.[1] || '' : '',
      optionC: isChoice ? body.options?.[2] || '' : '',
      optionD: isChoice ? body.options?.[3] || '' : '',
      statementA: isTrueFalse ? body.statements?.[0]?.content || '' : '',
      statementB: isTrueFalse ? body.statements?.[1]?.content || '' : '',
      statementC: isTrueFalse ? body.statements?.[2]?.content || '' : '',
      statementD: isTrueFalse ? body.statements?.[3]?.content || '' : '',
      optionAnswer: isChoice ? OPTION_LETTERS[body.correctOption] || '' : '',
      trueFalseAnswer: isTrueFalse ? trueFalseLabel(body.statements) : '',
      shortAnswer: body.section === 'III' ? body.correctText || '' : '',
      active: item.active ? 'Có' : 'Không',
      imageUrl: body.imageUrl || '',
    });
    row.alignment = { vertical: 'top', wrapText: true };
  });

  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' }, size: 11 };
  headerRow.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D4ED8' } };
  headerRow.alignment = { vertical: 'middle', horizontal: 'center', wrapText: true };
  headerRow.height = 30;
  sheet.views = [{ state: 'frozen', ySplit: 1 }];
  sheet.autoFilter = { from: 'A1', to: 'R1' };

  return Buffer.from(await workbook.xlsx.writeBuffer());
}

module.exports = { buildBankWorkbook, parseBankWorkbook };
