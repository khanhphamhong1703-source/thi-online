const asyncHandler = require('../../utils/asyncHandler');
const bank = require('./bank.service');
const ApiError = require('../../utils/ApiError');
const { recordActivity } = require('../activity/activity.service');
const { regradeExamAttempts } = require('./attempt.service');
const { assertExamOwner } = require('./exam.service');
const { parseBankWorkbook } = require('./bank.excel');
const { bankSchema } = require('./exam.validation');

const list = asyncHandler(async (req, res) => {
  const data = await bank.list(req.user.id);
  res.json({ success: true, data, pagination: { page: 1, total: data.length, totalPages: 1 } });
});

const get = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await bank.get(req.user.id, req.params.id) });
});

const exportBank = asyncHandler(async (req, res) => {
  const { buffer, name } = await bank.exportBank(req.user.id, req.params.id);
  const safeName =
    String(name)
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/gi, 'd')
      .replace(/[^A-Za-z0-9._-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'ngan-hang';

  res.setHeader(
    'Content-Type',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  );
  res.setHeader('Content-Disposition', `attachment; filename="ngan-hang-${safeName}.xlsx"`);
  res.send(buffer);
});

const previewImport = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'Vui lòng chọn file Excel .xlsx');
  const data = await parseBankWorkbook(req.file.buffer);
  res.json({ success: true, data });
});

const importBank = asyncHandler(async (req, res) => {
  if (!req.file) throw new ApiError(400, 'Vui lòng chọn file Excel .xlsx');
  const parsed = await parseBankWorkbook(req.file.buffer);
  if (!parsed.items.length) {
    throw new ApiError(
      422,
      parsed.errors.length
        ? `Không có câu hợp lệ trong file (${parsed.errors.length} câu lỗi)`
        : 'File không có câu hỏi nào để nhập'
    );
  }

  const bankId = String(req.body.bankId || '').trim();
  if (bankId && !/^[a-f\d]{24}$/i.test(bankId)) {
    throw new ApiError(422, 'Ngân hàng nhận câu hỏi không hợp lệ');
  }

  let name = parsed.name;
  let subject = parsed.subject;
  if (!bankId) {
    const fields = bankSchema.safeParse({
      name: String(req.body.name || parsed.name || '').trim(),
      subject: String(req.body.subject || parsed.subject || '').trim(),
    });
    if (!fields.success) {
      throw new ApiError(
        422,
        'Vui lòng nhập tên ngân hàng và môn học',
        fields.error.issues.map((issue) => ({
          field: issue.path.join('.'),
          message: issue.message,
        }))
      );
    }
    name = fields.data.name;
    subject = fields.data.subject;
  }

  const data = await bank.importBank(req.user.id, {
    bankId: bankId || null,
    name,
    subject,
    items: parsed.items,
  });
  res.status(201).json({
    success: true,
    message: `Đã nhập ${data.added} câu hỏi`,
    data,
  });
});

const importItems = asyncHandler(async (req, res) => {
  const data = await bank.importItems(req.user.id, req.params.id, req.body.items);
  res.json({ success: true, message: `Đã thêm ${data.added} câu hỏi`, data });
});

const save = asyncHandler(async (req, res) => {
  const data = await bank.save(req.user.id, req.params.id, req.body);
  res.json({ success: true, message: 'Đã lưu ngân hàng', data });
});

const remove = asyncHandler(async (req, res) => {
  const data = await bank.remove(req.user.id, req.params.id);
  res.json({ success: true, message: 'Đã xóa ngân hàng', data });
});

const changeItems = asyncHandler(async (req, res) => {
  const items = req.method === 'DELETE' ? [] : req.body.items || [req.body];
  const data = await bank.changeItems(req.user.id, req.params.id, items, req.params.itemId);
  res.json({ success: true, message: 'Đã cập nhật ngân hàng', data });
});

const preview = asyncHandler(async (req, res) => {
  const data = await bank.preview(req.user.id, req.body, req.params.id);
  res.json({ success: true, data });
});

const correct = asyncHandler(async (req, res) => {
  const data = await bank.correct(req.user.id, req.params.id, req.body);
  res.json({ success: true, message: 'Đã cập nhật đáp án', data });
});

const regradeQuestion = asyncHandler(async (req, res) => {
  const exam = await assertExamOwner(req.params.id, req.user.id);
  const question = exam.questions.find(q => q.id === req.params.itemId);
  if (!exam.frozenAt || !question) throw new ApiError(404, 'Không tìm thấy câu hỏi');
  const regraded = await regradeExamAttempts(exam.id, question.id);
  await recordActivity({
    req, category: 'EXAM', action: 'EXAM_REGRADE', targetType: 'EXAM',
    targetId: exam.id, targetLabel: exam.title,
    data: { title: exam.title, questionId: question.id, attemptCount: regraded },
  });
  res.json({ success: true, message: 'Đã chấm lại', data: { regraded } });
});

module.exports = {
  list,
  get,
  exportBank,
  previewImport,
  importBank,
  importItems,
  save,
  remove,
  changeItems,
  preview,
  correct,
  regradeQuestion,
};
