const { z } = require('zod');
const {
  DEFAULT_TRUE_FALSE_SCORES,
  isValidShortAnswer,
} = require('./exam.grading');

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');

const questionImageUrl = z
  .string()
  .trim()
  .max(300, 'Đường dẫn ảnh quá dài')
  .refine(
    (value) =>
      value === '' ||
      /^\/api\/uploads\/questions\/[a-f0-9]{32}\.(?:jpg|png|webp)$/.test(value),
    'Đường dẫn ảnh không hợp lệ'
  )
  .optional()
  .default('');

const statementSchema = z.object({
  content: z
    .string()
    .trim()
    .min(1, 'Vui lòng nhập nội dung ý')
    .max(1000, 'Nội dung ý tối đa 1000 ký tự'),
  correct: z.boolean(),
});

const questionSchema = z
  .object({
    id: objectId.optional(),
    content: z
      .string()
      .trim()
      .min(1, 'Vui lòng nhập nội dung câu hỏi')
      .max(2000, 'Nội dung câu hỏi tối đa 2000 ký tự'),
    options: z
      .array(z.string().trim().min(1, 'Đáp án không được để trống').max(500))
      .max(6, 'Tối đa 6 đáp án')
      .optional()
      .default([]),
    correctOption: z.coerce.number().int().min(0, 'Đáp án đúng không hợp lệ').optional().default(0),
    statements: z.array(statementSchema).length(4, 'Phần II cần đúng 4 ý').optional(),
    correctText: z.string().trim().max(4, 'Đáp án ngắn tối đa 4 ký tự').optional().default(''),
    imageUrl: questionImageUrl,
    points: z.coerce.number().positive('Điểm phải lớn hơn 0').max(100, 'Điểm tối đa 100'),
    section: z.enum(['I', 'II', 'III']).default('I'),
  })
  .superRefine((question, context) => {
    if (question.section === 'I') {
      if (question.options.length < 2) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Cần ít nhất 2 đáp án',
          path: ['options'],
        });
      }
      if (question.correctOption >= question.options.length) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Đáp án đúng không hợp lệ',
          path: ['correctOption'],
        });
      }
      return;
    }

    if (question.section === 'II' && (!question.statements || question.statements.length !== 4)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Phần II cần đúng 4 ý',
        path: ['statements'],
      });
    }

    if (question.section === 'III' && !isValidShortAnswer(question.correctText)) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Đáp án ngắn không hợp lệ',
        path: ['correctText'],
      });
    }
  });

const level = z.enum(['NB', 'TH', 'VD', 'VDC']);
const points = z.number().min(0.01).max(100).multipleOf(0.01);
const drawRuleSchema = z.object({
  section: z.enum(['I', 'II', 'III']),
  level,
  count: z.number().int().min(1).max(200),
});
const drawGroupSchema = z
  .object({
    id: z.string().trim().max(64).optional(),
    label: z.string().trim().max(160).optional().default(''),
    topics: z.array(z.string().trim().max(160)).max(50).optional().default([]),
    rules: z.array(drawRuleSchema).min(1, 'Chọn ít nhất một câu').max(12),
  })
  .superRefine((group, context) => {
    const keys = group.rules.map(rule => rule.section + rule.level);
    if (new Set(keys).size !== keys.length) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Nhóm câu hỏi bị lặp',
        path: ['rules'],
      });
    }
  });
const drawPlanSchema = z
  .object({
    bankId: objectId,
    points: z.object({ I: points, III: points }),
    rules: z.array(drawRuleSchema).min(1, 'Chọn ít nhất một câu').max(12).optional(),
    groups: z.array(drawGroupSchema).min(1, 'Chọn ít nhất một nhóm').max(6).optional(),
  })
  .refine(
    plan => Boolean(plan.rules) !== Boolean(plan.groups),
    'Chọn ma trận rút câu theo nhóm hoặc ma trận cũ'
  )
  .refine(
    plan =>
      !plan.rules ||
      new Set(plan.rules.map(rule => rule.section + rule.level)).size ===
        plan.rules.length,
    'Nhóm câu hỏi bị lặp'
  )
  .refine(plan => {
    const rules = plan.groups
      ? plan.groups.flatMap(group => group.rules)
      : plan.rules || [];
    return rules.reduce((sum, rule) => sum + rule.count, 0) <= 200;
  }, 'Tối đa 200 câu cho một lượt')
  .refine(
    plan =>
      !plan.groups ||
      plan.groups.length === 1 ||
      plan.groups.every(group => group.topics.length > 0),
    'Khi có nhiều nhóm, mỗi nhóm phải chọn nhóm câu hỏi'
  )
  .refine(plan => {
    if (!plan.groups) return true;
    const topics = plan.groups.flatMap(group => group.topics);
    return new Set(topics).size === topics.length;
  }, 'Các nhóm không được dùng trùng nhóm câu hỏi');

const bankSchema = z.object({
  name: z.string().trim().min(1).max(160),
  subject: z.string().trim().min(1).max(100),
});
const bankItemSchema = z.object({
  level,
  topic: z.string().trim().max(160).default(''),
  active: z.boolean().default(true),
  body: z.preprocess(value => {
    if (value?.section === 'I' && !Number.isInteger(value.correctOption)) return null;
    return value;
  }, questionSchema).refine(q => q.section !== 'I' || q.options.length === 4,
    'Câu trắc nghiệm cần 4 phương án'),
});
const correctionSchema = z.object({
  questionId: objectId,
  updatedAt: z.coerce.date(),
  fullCredit: z.boolean().default(false),
  updateBank: z.boolean().default(false),
  correctOption: z.number().int().min(0).max(3).optional(),
  correctText: z.string().trim().refine(isValidShortAnswer, 'Đáp án ngắn không hợp lệ').optional(),
  correctStatements: z.array(z.boolean()).length(4).optional(),
});

const examFields = {
  drawPlan: drawPlanSchema.optional(),
  title: z.string().trim().min(3, 'Tên đề thi phải có ít nhất 3 ký tự').max(200),
  subject: z.string().trim().min(1, 'Vui lòng nhập môn học').max(100),
  description: z.string().trim().max(1000, 'Mô tả tối đa 1000 ký tự').optional().nullable(),
  classIds: z
    .array(objectId)
    .min(0)
    .max(20, 'Tối đa 20 lớp cho một đề thi'),
  durationMinutes: z.coerce.number().int().min(1, 'Thời lượng tối thiểu 1 phút').max(300),
  openAt: z.coerce.date({ message: 'Thời gian mở không hợp lệ' }),
  closeAt: z.preprocess(
    (value) => (value === '' || value === null ? null : value),
    z.coerce
      .date({ message: 'Thời gian đóng không hợp lệ' })
      .nullable()
      .optional()
  ),
  maxAttempts: z.coerce
    .number()
    .int()
    .min(0, 'Số lượt làm không được âm')
    .max(100, 'Số lượt làm tối đa là 100'),
  trueFalseScores: z
    .array(z.coerce.number().min(0, 'Điểm không được âm').max(100, 'Điểm tối đa 100'))
    .length(4, 'Cần đủ 4 mức điểm Đúng/Sai')
    .refine(scores => scores[3] > 0 && scores.every((value, i) => !i || value >= scores[i - 1]),
      'Điểm Đúng/Sai phải tăng hoặc giữ nguyên, mức 4 ý phải lớn hơn 0')
    .default(DEFAULT_TRUE_FALSE_SCORES),
  shuffleQuestions: z.boolean().default(false),
  shuffleOptions: z.boolean().default(false),
  showScore: z.boolean().default(true),
  sectionTitles: z
    .object({
      I: z.string().trim().max(120, 'Tên phần tối đa 120 ký tự').default(''),
      II: z.string().trim().max(120, 'Tên phần tối đa 120 ký tự').default(''),
      III: z.string().trim().max(120, 'Tên phần tối đa 120 ký tự').default(''),
    })
    .default({ I: '', II: '', III: '' }),
};

function withDateOrder(schema) {
  return schema.refine(
    (data) =>
      !data.closeAt ||
      new Date(data.closeAt).getTime() > new Date(data.openAt).getTime(),
    {
      message: 'Thời gian kết thúc phải sau thời gian mở',
      path: ['closeAt'],
    }
  );
}

const createExamSchema = withDateOrder(
  z.object({
    ...examFields,
    questions: z.array(questionSchema).min(1, 'Đề thi cần ít nhất một câu hỏi').max(200).optional(),
  }).refine(data => Boolean(data.drawPlan) !== Boolean(data.questions), 'Chọn đề cố định hoặc ma trận rút câu')
);

const updateExamSchema = withDateOrder(
  z.object({
    ...examFields,
    questions: z.array(questionSchema).min(1, 'Đề thi cần ít nhất một câu hỏi').max(200).optional(),
  })
);

const listExamsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  search: z.string().trim().max(100).optional().default(''),
  classId: objectId.optional(),
});

const examIdSchema = z.object({ id: objectId });

const attemptDetailParamsSchema = z.object({
  id: objectId,
  attemptId: objectId,
});

const resultsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  search: z.string().trim().max(100).optional().default(''),
  classId: objectId.optional(),
  sort: z
    .enum([
      'student',
      'attemptNumber',
      'exitCount',
      'startedAt',
      'submittedAt',
      'status',
      'score',
    ])
    .optional()
    .default('startedAt'),
  dir: z.enum(['asc', 'desc']).optional().default('desc'),
  status: z
    .enum(['all', 'IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'NOT_STARTED'])
    .optional()
    .default('all'),
});

const exportResultsQuerySchema = z.object({
  classId: objectId.optional(),
});

const publicExamsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(50).default(12),
  search: z.string().trim().max(100).optional().default(''),
});

const startAttemptSchema = z.object({
  studentCode: z.string().trim().min(1, 'Vui lòng nhập mã học sinh').max(30),
  accessCode: z
    .string()
    .trim()
    .length(6, 'Mã ca thi phải có 6 ký tự')
    .transform((value) => value.toUpperCase()),
});

const attemptIdSchema = z.object({ id: objectId });

const answerSchema = z.object({
  questionId: objectId,
  selectedOption: z.coerce.number().int().min(0).optional(),
  statementAnswers: z.array(z.boolean().nullable()).length(4).optional(),
  textAnswer: z.string().trim().max(4).optional(),
});

const saveAnswersSchema = z.object({
  answers: z.array(answerSchema).max(200),
});

const submitAttemptSchema = z
  .object({
    answers: z.array(answerSchema).max(200).optional(),
  })
  .optional()
  .default({});

module.exports = {
  drawPlanSchema,
  bankSchema,
  bankItemSchema,
  bankBatchSchema: z.object({ items: z.array(bankItemSchema).min(1).max(500) }),
  itemParams: z.object({ id: objectId, itemId: objectId }),
  correctionSchema,
  createExamSchema,
  updateExamSchema,
  listExamsQuerySchema,
  examIdSchema,
  attemptDetailParamsSchema,
  resultsQuerySchema,
  exportResultsQuerySchema,
  publicExamsQuerySchema,
  startAttemptSchema,
  attemptIdSchema,
  saveAnswersSchema,
  submitAttemptSchema,
};
