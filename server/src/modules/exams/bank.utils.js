function fingerprint(body = {}) {
  const texts = [
    body.content || '',
    body.imageUrl || '',
    ...(body.options || []),
    ...(body.statements || []).map((item) => item?.content || ''),
  ];
  return JSON.stringify([
    body.section || '',
    ...texts.map((text) => String(text).trim().replace(/\s+/g, ' ')),
  ]);
}

module.exports = { fingerprint };
