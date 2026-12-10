const crypto = require('crypto');
const fs = require('fs/promises');
const path = require('path');
const ApiError = require('../../utils/ApiError');
const {
  QUESTION_IMAGE_DIR,
  QUESTION_IMAGE_URL_PREFIX,
  ensureUploadDirs,
} = require('../../config/uploads');

const IMAGE_TYPES = [
  {
    ext: 'jpg',
    mimeType: 'image/jpeg',
    matches: (buffer) =>
      buffer.length > 2 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff,
  },
  {
    ext: 'png',
    mimeType: 'image/png',
    matches: (buffer) =>
      buffer.length > 7 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47,
  },
  {
    ext: 'webp',
    mimeType: 'image/webp',
    matches: (buffer) =>
      buffer.length > 11 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP',
  },
];

async function saveQuestionImage(file) {
  const buffer = file?.buffer;
  if (!buffer?.length) {
    throw new ApiError(400, 'Vui lòng chọn ảnh cần tải lên');
  }

  const type = IMAGE_TYPES.find((item) => item.matches(buffer));
  if (!type) {
    throw new ApiError(400, 'Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP');
  }

  ensureUploadDirs();
  const filename = `${crypto.randomBytes(16).toString('hex')}.${type.ext}`;
  await fs.writeFile(path.join(QUESTION_IMAGE_DIR, filename), buffer);

  return {
    url: `${QUESTION_IMAGE_URL_PREFIX}/${filename}`,
    size: buffer.length,
    mimeType: type.mimeType,
  };
}

module.exports = { saveQuestionImage };
