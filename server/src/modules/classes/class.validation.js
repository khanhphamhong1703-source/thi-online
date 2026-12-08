const { z } = require('zod');

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'ID không hợp lệ');

const classBodySchema = z.object({
  name: z.string().trim().min(1, 'Vui lòng nhập tên lớp').max(100, 'Tên lớp tối đa 100 ký tự'),
  schoolYear: z
    .string()
    .trim()
    .max(20, 'Năm học tối đa 20 ký tự')
    .optional()
    .nullable(),
  description: z.string().trim().max(500, 'Mô tả tối đa 500 ký tự').optional().nullable(),
});

const updateClassSchema = classBodySchema.partial().refine(
  (data) => Object.keys(data).length > 0,
  { message: 'Cần ít nhất một trường để cập nhật' }
);

const listClassesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(10),
  search: z.string().trim().max(100).optional().default(''),
});

const classIdSchema = z.object({ id: objectId });

const moveClassSchema = z.object({
  direction: z.enum(['up', 'down'], { message: 'Hướng di chuyển không hợp lệ' }),
});

module.exports = {
  classBodySchema,
  updateClassSchema,
  listClassesQuerySchema,
  classIdSchema,
  moveClassSchema,
  objectId,
};
