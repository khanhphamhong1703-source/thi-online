const prisma = require('../../config/prisma');
const ApiError = require('../../utils/ApiError');
const { withTransactionRetry } = require('../../utils/transaction');
const { shuffleArray } = require('./exam.utils');
const { normalizeTrueFalseScores } = require('./exam.grading');
const { fingerprint } = require('./bank.utils');
const { buildBankWorkbook } = require('./bank.excel');

async function ownedBank(db, teacherId, id) {
  const bank = await db.questionBank.findFirst({ where: { id, teacherId } });
  if (!bank) throw new ApiError(404, 'Không tìm thấy ngân hàng câu hỏi');
  return bank;
}

async function list(teacherId) {
  const banks = await prisma.questionBank.findMany({
    where: { teacherId },
    orderBy: { updatedAt: 'desc' },
    include: { items: { select: { level: true, topic: true, active: true, body: true } } },
  });
  return banks.map(({ items, ...bank }) => {
    const available = {};
    const topicAvailable = {};
    const topics = new Set();
    let untagged = 0;
    for (const item of items) {
      if (!item.active) continue;
      const section = item.body.section;
      const topic = item.topic || '';
      const key = section + item.level;
      available[key] = (available[key] || 0) + 1;
      if (topic) topics.add(topic);
      else untagged += 1;
      const topicKey = section + '|' + item.level + '|' + topic;
      topicAvailable[topicKey] = (topicAvailable[topicKey] || 0) + 1;
    }
    return {
      ...bank,
      available,
      topicAvailable,
      topics: [...topics].sort((a, b) => a.localeCompare(b, 'vi', { numeric: true })),
      untagged,
      count: items.length,
    };
  });
}

async function get(teacherId, id) {
  const bank = await ownedBank(prisma, teacherId, id);
  const items = await prisma.bankQuestion.findMany({
    where: { bankId: id }, orderBy: { createdAt: 'desc' },
  });
  return { ...bank, items };
}

async function save(teacherId, id, data) {
  if (!id) return prisma.questionBank.create({ data: { teacherId, ...data } });
  await ownedBank(prisma, teacherId, id);
  return prisma.questionBank.update({ where: { id, teacherId }, data });
}

async function remove(teacherId, id) {
  return withTransactionRetry(async db => {
    const bank = await ownedBank(db, teacherId, id);
    const exams = await db.exam.findMany({
      where: { teacherId },
      select: { title: true, frozenAt: true, drawPlan: true },
    });
    const using = exams.filter(exam => exam.drawPlan && exam.drawPlan.bankId === id);
    const pending = using.filter(exam => !exam.frozenAt);
    if (pending.length) {
      const titles = pending.slice(0, 3).map(exam => '“' + exam.title + '”').join(', ') +
        (pending.length > 3 ? ' và ' + (pending.length - 3) + ' đề khác' : '');
      throw new ApiError(
        409,
        'Ngân hàng đang được ' + pending.length + ' đề chưa bắt đầu sử dụng: ' + titles +
          '. Hãy xoá hoặc đổi ngân hàng cho các đề này trước.'
      );
    }
    const questions = await db.bankQuestion.count({ where: { bankId: id } });
    await db.bankQuestion.deleteMany({ where: { bankId: id } });
    await db.questionBank.delete({ where: { id } });
    return { id, name: bank.name, subject: bank.subject, questions, exams: using.length };
  });
}

async function changeItems(teacherId, bankId, items, itemId) {
  return withTransactionRetry(async db => {
    await ownedBank(db, teacherId, bankId);
    await db.questionBank.update({ where: { id: bankId, teacherId }, data: { updatedAt: new Date() } });
    const current = await db.bankQuestion.findMany({
      where: { bankId }, select: { id: true, body: true },
    });
    if (itemId && !current.some(item => item.id === itemId)) {
      throw new ApiError(404, 'Không tìm thấy câu hỏi');
    }
    const seen = new Set(current.filter(item => item.id !== itemId).map(item => fingerprint(item.body)));
    for (const item of items) {
      const key = fingerprint(item.body);
      if (seen.has(key)) throw new ApiError(409, 'Câu hỏi trùng nội dung: ' + item.body.content.slice(0, 70));
      seen.add(key);
    }
    if (!itemId) return db.bankQuestion.createMany({ data: items.map(item => ({ ...item, bankId })) });
    const where = { id: itemId, bankId };
    if (!items.length) return db.bankQuestion.delete({ where });
    return db.bankQuestion.update({ where, data: items[0] });
  });
}

function normalizePlan(plan) {
  if (Array.isArray(plan.groups)) return plan;
  return {
    ...plan,
    groups: [{ label: '', topics: [], rules: plan.rules || [] }],
  };
}

function groupLabel(group, index) {
  if (group.label) return group.label;
  if (group.topics && group.topics.length) return group.topics.join(', ');
  return 'Nhóm ' + (index + 1);
}

function groupPool(plan, questions) {
  const groups = normalizePlan(plan).groups || [];
  return groups.flatMap((group, groupIndex) => {
    const topics = new Set(group.topics || []);
    return group.rules.map(rule => {
      const candidates = questions.filter(q =>
        q.section === rule.section && q.level === rule.level &&
        (!topics.size || topics.has(q.topic))
      );
      if (candidates.length < rule.count) {
        throw new ApiError(409, groupLabel(group, groupIndex) + ' · Phần ' +
          rule.section + ' · ' + rule.level + ' chỉ có ' + candidates.length + '/' +
          rule.count + ' câu đang sử dụng. Vui lòng kiểm tra ngân hàng.');
      }
      return { candidates, count: rule.count };
    });
  });
}

async function sourcePool(db, teacherId, plan, scores) {
  await ownedBank(db, teacherId, plan.bankId);
  const items = await db.bankQuestion.findMany({
    where: { bankId: plan.bankId, active: true }, orderBy: { id: 'asc' },
  });
  const maxTrueFalse = normalizeTrueFalseScores(scores)[3];
  const questions = items.map(({ body, level, topic, id }, order) => ({
    sourceId: id, level, order, topic: topic || '', section: body.section, content: body.content,
    options: body.options, correctOption: body.correctOption,
    statements: body.statements, correctText: body.correctText, imageUrl: body.imageUrl || null,
    points: body.section === 'II' ? maxTrueFalse : plan.points[body.section],
  }));
  return groupPool(plan, questions).flatMap(group => group.candidates);
}

// The first successful start and its frozen pool commit in the same transaction.
async function freezePool(db, exam) {
  if (exam.frozenAt) return;
  await db.exam.update({ where: { id: exam.id }, data: { frozenAt: new Date() } });
  const pool = await sourcePool(db, exam.teacherId, exam.drawPlan, exam.trueFalseScores);
  await db.question.createMany({ data: pool.map(question => ({ ...question, examId: exam.id })) });
}

function draw(plan, pool, prior = new Set()) {
  return groupPool(plan, pool).flatMap(({ candidates, count }) => {
    const shuffled = shuffleArray(candidates);
    // Prefer unseen questions on a new attempt, then reuse only as needed.
    const fresh = shuffled.filter(q => !prior.has(q.id));
    return fresh.concat(shuffled.filter(q => prior.has(q.id))).slice(0, count);
  }).sort((a, b) => a.section.localeCompare(b.section) || a.order - b.order);
}

async function preview(teacherId, plan, examId) {
  let pool;
  if (examId) {
    const exam = await prisma.exam.findFirst({ where: { id: examId, teacherId } });
    if (!exam?.drawPlan) throw new ApiError(404, 'Không tìm thấy ca thi ngẫu nhiên');
    plan = exam.drawPlan;
    if (exam.frozenAt) pool = await prisma.question.findMany({ where: { examId } });
    else pool = await sourcePool(prisma, teacherId, plan, exam.trueFalseScores);
    return draw(plan, pool).map(q => ({ ...q, points: q.section === 'II' ? exam.trueFalseScores[3] : q.points }));
  }
  pool = await sourcePool(prisma, teacherId, plan);
  return draw(plan, pool);
}

function answerPatch(question, body) {
  if (body.fullCredit) return { fullCredit: true };
  const patch = { fullCredit: false };
  if (question.section === 'I' && body.correctOption < question.options.length) {
    patch.correctOption = body.correctOption;
  } else if (question.section === 'II' && body.correctStatements) {
    patch.statements = question.statements.map((item, i) => ({ ...item, correct: body.correctStatements[i] }));
  } else if (question.section === 'III' && body.correctText) {
    patch.correctText = body.correctText;
  } else {
    throw new ApiError(422, 'Đáp án không phù hợp với dạng câu hỏi');
  }
  return patch;
}

function keyLabel(question) {
  if (question.fullCredit) return 'Đủ điểm';
  if (question.section === 'I') return 'ABCD'[question.correctOption];
  if (question.section === 'III') return question.correctText;
  return question.statements.map(item => item.correct ? 'Đ' : 'S').join('');
}

async function correct(teacherId, examId, data) {
  return withTransactionRetry(async db => {
    const exam = await db.exam.findFirst({ where: { id: examId, teacherId } });
    if (!exam?.frozenAt) throw new ApiError(404, 'Không tìm thấy ca thi đã chốt');
    const question = await db.question.findFirst({ where: { id: data.questionId, examId } });
    if (!question) throw new ApiError(404, 'Không tìm thấy câu hỏi trong ca thi');
    if (question.updatedAt.getTime() !== data.updatedAt.getTime()) throw new ApiError(409, 'Đáp án đã thay đổi. Hãy tải lại trang.');
    const patch = answerPatch(question, data);
    if (data.updateBank && !data.fullCredit) {
      await ownedBank(db, teacherId, exam.drawPlan.bankId);
      const source = await db.bankQuestion.findFirst({
        where: { id: question.sourceId, bankId: exam.drawPlan.bankId },
      });
      if (!source || fingerprint(source.body) !== fingerprint(question)) {
        throw new ApiError(409, 'Câu gốc đã thay đổi hoặc bị xóa. Hãy chọn chỉ sửa trong ca thi.');
      }
      const { fullCredit, ...key } = patch;
      await db.bankQuestion.update({ where: { id: source.id }, data: { body: { ...source.body, ...key } } });
    }
    const updated = await db.question.update({ where: { id: question.id }, data: patch });
    const entry = {
      questionId: question.id, at: new Date().toISOString(),
      before: keyLabel(question), after: keyLabel(updated), updateBank: data.updateBank && !data.fullCredit,
    };
    await db.exam.update({
      where: { id: examId },
      data: { keyHistory: [...(exam.keyHistory || []), entry] },
    });
    return updated;
  });
}

async function exportBank(teacherId, id) {
  const bank = await get(teacherId, id);
  return { buffer: await buildBankWorkbook(bank), name: bank.name };
}

function dedupe(items) {
  const seen = new Set();
  const fresh = [];
  for (const item of items) {
    const key = fingerprint(item.body);
    if (seen.has(key)) continue;
    seen.add(key);
    fresh.push(item);
  }
  return fresh;
}

async function importBank(teacherId, { bankId, name, subject, items }) {
  if (!Array.isArray(items) || !items.length) {
    throw new ApiError(422, 'File không có câu hỏi hợp lệ để nhập');
  }
  return withTransactionRetry(async db => {
    let targetId = bankId || null;
    if (targetId) await ownedBank(db, teacherId, targetId);

    const unique = dedupe(items);
    const current = targetId
      ? await db.bankQuestion.findMany({
          where: { bankId: targetId },
          select: { body: true },
        })
      : [];
    const seen = new Set(current.map((entry) => fingerprint(entry.body)));
    const fresh = unique.filter((item) => {
      const key = fingerprint(item.body);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });

    if (!targetId) {
      if (!fresh.length) throw new ApiError(422, 'File không có câu hỏi mới để nhập');
      const created = await db.questionBank.create({ data: { teacherId, name, subject } });
      targetId = created.id;
    }

    if (fresh.length) {
      await db.bankQuestion.createMany({
        data: fresh.map((item) => ({
          bankId: targetId,
          level: item.level,
          topic: item.topic,
          active: item.active,
          body: item.body,
        })),
      });
    }
    await db.questionBank.update({ where: { id: targetId }, data: { updatedAt: new Date() } });
    const bank = await db.questionBank.findUnique({ where: { id: targetId } });
    return {
      id: targetId,
      name: bank.name,
      subject: bank.subject,
      added: fresh.length,
      skipped: items.length - fresh.length,
    };
  });
}

// Bulk nhập từ Word/Text: bỏ qua câu đã có thay vì làm hỏng cả lần nhập.
async function importItems(teacherId, bankId, items) {
  return withTransactionRetry(async db => {
    await ownedBank(db, teacherId, bankId);
    const current = await db.bankQuestion.findMany({
      where: { bankId },
      select: { body: true },
    });
    const seen = new Set(current.map((entry) => fingerprint(entry.body)));
    const fresh = [];
    for (const item of items) {
      const key = fingerprint(item.body);
      if (seen.has(key)) continue;
      seen.add(key);
      fresh.push(item);
    }
    if (fresh.length) {
      await db.bankQuestion.createMany({
        data: fresh.map((item) => ({
          bankId,
          level: item.level,
          topic: item.topic,
          active: item.active,
          body: item.body,
        })),
      });
    }
    await db.questionBank.update({ where: { id: bankId }, data: { updatedAt: new Date() } });
    return { added: fresh.length, skipped: items.length - fresh.length };
  });
}

module.exports = {
  list,
  get,
  save,
  changeItems,
  sourcePool,
  freezePool,
  draw,
  preview,
  correct,
  exportBank,
  importBank,
  importItems,
  remove,
};
