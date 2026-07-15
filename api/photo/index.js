const { getContainerClient } = require('../shared/blobClient');
const { isAuthenticated } = require('../shared/auth');

module.exports = async function (context, req) {
  if (!isAuthenticated(req)) {
    context.res = { status: 401, body: { error: 'Non authentifié.' } };
    return;
  }

  const id = context.bindingData.id;
  const type = req.query && req.query.type === 'avatar' ? 'avatar' : 'doc';

  try {
    const container = getContainerClient();
    const blob = container.getBlockBlobClient(`${id}-${type}.jpg`);
    const buffer = await blob.downloadToBuffer();
    context.res = {
      status: 200,
      body: { dataUrl: `data:image/jpeg;base64,${buffer.toString('base64')}` }
    };
  } catch (e) {
    context.res = { status: 404, body: { error: 'Image introuvable.' } };
  }
};
