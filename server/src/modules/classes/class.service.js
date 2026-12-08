const prisma = require('../../config/prisma');
const ApiError = require('../../utils/ApiError');
const { getPagination, paginationMeta } = require('../../utils/pagination');

function buildSearchText(name, schoolYear) {
  return [name, schoolYear || ''].join(' ').toLowerCase();
}

function normalizeOptional(value) {
  if (value === undefined) return undefined;
  const trimmed = String(value || '').trim();
  return trimmed || null;
}

async function assertClassOwner(classId, teacherId) {
  const classroom = await prisma.class.findFirst({
    where: { id: classId, teacherId },
    include: { _count: { select: { enrollments: true } } },
  });

  if (!classroom) {
    throw new ApiError(404, 'Không tìm thấy lớp học');
  }

  return classroom;
}

async function listClasses(teacherId, { page, limit, search }) {
  const { page: safePage, limit: safeLimit, skip } = getPagination(page, limit);
  const where = { teacherId, isArchived: false };

  if (search) {
    where.searchText = { contains: search.toLowerCase() };
  }

  const [classes, total] = await Promise.all([
    prisma.class.findMany({
      where,
      include: { _count: { select: { enrollments: true } } },
      orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
      skip,
      take: safeLimit,
    }),
    prisma.class.count({ where }),
  ]);

  return {
    items: classes,
    pagination: paginationMeta(total, safePage, safeLimit),
  };
}

async function getClass(classId, teacherId) {
  return assertClassOwner(classId, teacherId);
}

async function createClass(teacherId, payload) {
  return prisma.class.create({
    data: {
      name: payload.name,
      schoolYear: normalizeOptional(payload.schoolYear),
      description: normalizeOptional(payload.description),
      teacherId,
      searchText: buildSearchText(payload.name, normalizeOptional(payload.schoolYear)),
    },
    include: { _count: { select: { enrollments: true } } },
  });
}

async function updateClass(classId, teacherId, payload) {
  const existing = await assertClassOwner(classId, teacherId);
  if (existing.isArchived) {
    throw new ApiError(400, 'Lớp học đã được lưu trữ, không thể chỉnh sửa');
  }

  const data = {};
  if (payload.name !== undefined) data.name = payload.name;
  if (payload.schoolYear !== undefined) data.schoolYear = normalizeOptional(payload.schoolYear);
  if (payload.description !== undefined) data.description = normalizeOptional(payload.description);

  const name = data.name ?? existing.name;
  const schoolYear = data.schoolYear ?? existing.schoolYear;
  data.searchText = buildSearchText(name, schoolYear);

  return prisma.class.update({
    where: { id: classId },
    data,
    include: { _count: { select: { enrollments: true } } },
  });
}

async function moveClass(classId, teacherId, direction) {
  const existing = await assertClassOwner(classId, teacherId);
  if (existing.isArchived) {
    throw new ApiError(400, 'Lớp học đã được lưu trữ, không thể sắp xếp');
  }

  const classes = await prisma.class.findMany({
    where: { teacherId, isArchived: false },
    orderBy: [{ sortOrder: 'asc' }, { createdAt: 'desc' }],
    select: { id: true, sortOrder: true },
  });

  const index = classes.findIndex((item) => item.id === classId);
  const targetIndex = direction === 'up' ? index - 1 : index + 1;
  if (targetIndex < 0) {
    throw new ApiError(400, 'Lớp học đã ở vị trí đầu tiên');
  }
  if (targetIndex >= classes.length) {
    throw new ApiError(400, 'Lớp học đã ở vị trí cuối cùng');
  }

  const ordered = [...classes];
  const [moved] = ordered.splice(index, 1);
  ordered.splice(targetIndex, 0, moved);

  await Promise.all(
    ordered
      .map((item, position) => ({ item, position }))
      .filter(({ item, position }) => item.sortOrder !== position)
      .map(({ item, position }) =>
        prisma.class.update({ where: { id: item.id }, data: { sortOrder: position } })
      )
  );

  return { id: moved.id, sortOrder: targetIndex };
}

async function archiveClass(classId, teacherId) {
  const existing = await assertClassOwner(classId, teacherId);
  if (existing.isArchived) {
    throw new ApiError(400, 'Lớp học đã được lưu trữ trước đó');
  }
  return prisma.class.update({
    where: { id: classId },
    data: { isArchived: true },
    include: { _count: { select: { enrollments: true } } },
  });
}

async function getTeacherDashboard(teacherId) {
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

  const [totalClasses, totalStudents, newClasses, recentClasses] = await Promise.all([
    prisma.class.count({ where: { teacherId, isArchived: false } }),
    prisma.student.count({
      where: {
        enrollments: {
          some: { class: { teacherId, isArchived: false } },
        },
      },
    }),
    prisma.class.count({
      where: {
        teacherId,
        isArchived: false,
        createdAt: { gte: thirtyDaysAgo },
      },
    }),
    prisma.class.findMany({
      where: { teacherId, isArchived: false },
      include: { _count: { select: { enrollments: true } } },
      orderBy: { createdAt: 'desc' },
      take: 5,
    }),
  ]);

  return {
    totals: { classes: totalClasses, students: totalStudents, newClasses },
    recentClasses,
  };
}

module.exports = {
  assertClassOwner,
  listClasses,
  getClass,
  createClass,
  updateClass,
  moveClass,
  archiveClass,
  getTeacherDashboard,
};
