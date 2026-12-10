const MAX_DIMENSION = 1600;
const SKIP_RESIZE_BYTES = 700 * 1024;
const OUTPUT_QUALITY = 0.9;
const SUPPORTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

function loadImageElement(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Không đọc được ảnh đã chọn'));
    };
    image.src = url;
  });
}

export function isSupportedImage(file) {
  return Boolean(file && SUPPORTED_TYPES.includes(file.type));
}

// Thu nhỏ ảnh chụp điện thoại trước khi tải lên để không vượt giới hạn 8 MB của máy chủ.
export async function prepareImageForUpload(file) {
  if (!isSupportedImage(file)) {
    throw new Error('Chỉ chấp nhận ảnh JPEG, PNG hoặc WebP');
  }

  const image = await loadImageElement(file);
  const longestSide = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = longestSide > MAX_DIMENSION ? MAX_DIMENSION / longestSide : 1;
  if (scale === 1 && file.size <= SKIP_RESIZE_BYTES) {
    return file;
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) return file;
  context.drawImage(image, 0, 0, canvas.width, canvas.height);

  const blob = await new Promise((resolve) =>
    canvas.toBlob(resolve, 'image/webp', OUTPUT_QUALITY)
  );
  if (!blob) return file;

  return new File([blob], 'question-image.webp', { type: 'image/webp' });
}
