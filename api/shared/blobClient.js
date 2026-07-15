const { BlobServiceClient } = require('@azure/storage-blob');

const CONTAINER_NAME = 'formateurs-photos';

function getContainerClient() {
  const conn = process.env.AZURE_STORAGE_CONNECTION_STRING;
  if (!conn) throw new Error('AZURE_STORAGE_CONNECTION_STRING manquante dans la configuration.');
  const service = BlobServiceClient.fromConnectionString(conn);
  return service.getContainerClient(CONTAINER_NAME);
}

async function ensureContainer(container) {
  try {
    await container.createIfNotExists();
  } catch (e) {
    // Le conteneur existe déjà ou erreur transitoire : on ignore.
  }
}

async function uploadImage(container, blobName, dataUrl) {
  const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
  const buffer = Buffer.from(base64, 'base64');
  const blockBlob = container.getBlockBlobClient(blobName);
  await blockBlob.uploadData(buffer, { blobHTTPHeaders: { blobContentType: 'image/jpeg' } });
}

async function deleteImageSafe(container, blobName) {
  try {
    await container.getBlockBlobClient(blobName).deleteIfExists();
  } catch (e) {
    // On ignore les erreurs de suppression (fichier déjà absent, etc.)
  }
}

module.exports = { getContainerClient, ensureContainer, uploadImage, deleteImageSafe };
