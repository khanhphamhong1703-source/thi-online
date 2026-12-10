const fs = require('fs');
const path = require('path');

const UPLOAD_ROOT = path.join(__dirname, '..', '..', 'uploads');
const QUESTION_IMAGE_DIR = path.join(UPLOAD_ROOT, 'questions');
const QUESTION_IMAGE_URL_PREFIX = '/api/uploads/questions';

function ensureUploadDirs() {
  fs.mkdirSync(QUESTION_IMAGE_DIR, { recursive: true });
}

module.exports = {
  UPLOAD_ROOT,
  QUESTION_IMAGE_DIR,
  QUESTION_IMAGE_URL_PREFIX,
  ensureUploadDirs,
};
