const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { MongoClient } = require('mongodb');

require('dotenv').config({ path: path.resolve(__dirname, '../.env') });
const uri = new URL(process.env.MONGODB_URI);
const databaseName = `viexam_image_${process.pid}_${Date.now()}`;
uri.pathname = `/${databaseName}`;
process.env.MONGODB_URI = uri.toString();
process.env.NODE_ENV = 'test';

const prisma = require('../src/config/prisma');
const app = require('../src/app');
const { signAccessToken } = require('../src/modules/auth/auth.tokens');
const { QUESTION_IMAGE_DIR } = require('../src/config/uploads');

const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64'
);

let teacher;
let server;
let baseUrl;
const uploadedFiles = [];

before(async () => {
  await prisma.$connect();
  teacher = await prisma.user.create({
    data: {
      username: 'image-teacher',
      fullName: 'Image Teacher',
      role: 'TEACHER',
      password: '$2b$10$' + 'a'.repeat(53),
    },
  });

  server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve) => server.close(resolve));
  for (const url of uploadedFiles) {
    fs.rmSync(path.join(QUESTION_IMAGE_DIR, path.basename(url)), { force: true });
  }
  await prisma.$disconnect();
  const client = await MongoClient.connect(process.env.MONGODB_URI);
  try {
    assert.equal(client.db().databaseName, databaseName);
    await client.db().dropDatabase();
  } finally {
    await client.close();
  }
});

function authHeaders(extra = {}) {
  return {
    authorization: `Bearer ${signAccessToken(teacher)}`,
    ...extra,
  };
}

async function uploadImage(buffer, type = 'image/png', name = 'screenshot.png') {
  const formData = new FormData();
  formData.append('file', new Blob([buffer], { type }), name);
  return fetch(`${baseUrl}/api/exams/images`, {
    method: 'POST',
    headers: authHeaders(),
    body: formData,
  });
}

const examPayload = {
  title: 'Đề có ảnh minh họa',
  subject: 'Tin học',
  classIds: [],
  durationMinutes: 45,
  openAt: new Date(),
  closeAt: null,
  maxAttempts: 1,
  trueFalseScores: [0.1, 0.25, 0.5, 1],
  shuffleQuestions: false,
  shuffleOptions: false,
  showScore: true,
  sectionTitles: { I: '', II: '', III: '' },
};

test('tải ảnh lên và phục vụ ảnh qua /api/uploads', async () => {
  const response = await uploadImage(PNG_BYTES);
  assert.equal(response.status, 201);
  const payload = await response.json();
  assert.match(payload.data.url, /^\/api\/uploads\/questions\/[a-f0-9]{32}\.png$/);
  uploadedFiles.push(payload.data.url);

  const imageResponse = await fetch(`${baseUrl}${payload.data.url}`);
  assert.equal(imageResponse.status, 200);
  assert.equal(imageResponse.headers.get('content-type'), 'image/png');
  const body = Buffer.from(await imageResponse.arrayBuffer());
  assert.equal(body.length, PNG_BYTES.length);
});

test('từ chối tệp không phải ảnh', async () => {
  const response = await uploadImage(Buffer.from('không phải ảnh'), 'text/plain', 'note.txt');
  assert.equal(response.status, 400);
  const payload = await response.json();
  assert.match(payload.message, /Chỉ chấp nhận ảnh/);
});

test('yêu cầu đăng nhập giáo viên', async () => {
  const formData = new FormData();
  formData.append('file', new Blob([PNG_BYTES], { type: 'image/png' }), 'shot.png');
  const response = await fetch(`${baseUrl}/api/exams/images`, {
    method: 'POST',
    body: formData,
  });
  assert.equal(response.status, 401);
});

test('đề lưu và trả lại ảnh của câu hỏi, xoá được ảnh khi cập nhật', async () => {
  const uploadResponse = await uploadImage(PNG_BYTES);
  const { url } = (await uploadResponse.json()).data;
  uploadedFiles.push(url);

  const questions = [
    {
      section: 'I',
      content: 'Cho bảng dữ liệu sau',
      imageUrl: url,
      options: ['A', 'B'],
      correctOption: 0,
      points: 1,
    },
  ];

  const createResponse = await fetch(`${baseUrl}/api/exams`, {
    method: 'POST',
    headers: authHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({ ...examPayload, questions }),
  });
  assert.equal(createResponse.status, 201);
  const created = (await createResponse.json()).data;
  assert.equal(created.questions[0].imageUrl, url);

  const detailResponse = await fetch(`${baseUrl}/api/exams/${created.id}`, {
    headers: authHeaders(),
  });
  const detail = (await detailResponse.json()).data;
  assert.equal(detail.questions[0].imageUrl, url);

  const updateResponse = await fetch(`${baseUrl}/api/exams/${created.id}`, {
    method: 'PATCH',
    headers: authHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({
      ...examPayload,
      questions: [{ ...questions[0], id: created.questions[0].id, imageUrl: '' }],
    }),
  });
  assert.equal(updateResponse.status, 200);
  const updated = (await updateResponse.json()).data;
  assert.equal(updated.questions[0].imageUrl, null);
});

test('từ chối đường dẫn ảnh bên ngoài hệ thống', async () => {
  const response = await fetch(`${baseUrl}/api/exams`, {
    method: 'POST',
    headers: authHeaders({ 'content-type': 'application/json' }),
    body: JSON.stringify({
      ...examPayload,
      questions: [
        {
          section: 'I',
          content: 'Câu hỏi',
          imageUrl: 'https://example.com/anh.png',
          options: ['A', 'B'],
          correctOption: 0,
          points: 1,
        },
      ],
    }),
  });
  assert.equal(response.status, 422);
  const payload = await response.json();
  assert.match(payload.details?.[0]?.message || '', /Đường dẫn ảnh không hợp lệ/);
});
