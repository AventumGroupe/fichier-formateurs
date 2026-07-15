const { getTableClient, ensureTable } = require('../shared/tableClient');
const { getContainerClient, ensureContainer, uploadImage, deleteImageSafe } = require('../shared/blobClient');
const { isAuthenticated } = require('../shared/auth');

const PARTITION = 'formateur';

module.exports = async function (context, req) {
  if (!isAuthenticated(req)) {
    context.res = { status: 401, body: { error: 'Non authentifié.' } };
    return;
  }

  let table;
  try {
    table = getTableClient();
    await ensureTable(table);
  } catch (e) {
    context.res = { status: 500, body: { error: e.message } };
    return;
  }

  if (req.method === 'GET') {
    try {
      const iter = table.listEntities({ queryOptions: { filter: `PartitionKey eq '${PARTITION}'` } });
      const records = [];
      for await (const entity of iter) {
        records.push(entityToRecord(entity));
      }
      context.res = { status: 200, body: records };
    } catch (e) {
      context.res = { status: 500, body: { error: e.message } };
    }
    return;
  }

  if (req.method === 'POST') {
    const rec = req.body;
    if (!rec || !rec.id) {
      context.res = { status: 400, body: { error: "Champ 'id' manquant." } };
      return;
    }
    try {
      const container = getContainerClient();
      await ensureContainer(container);

      let hasPhoto = false;
      let hasAvatar = false;
      if (rec.photo) {
        await uploadImage(container, `${rec.id}-doc.jpg`, rec.photo);
        hasPhoto = true;
      }
      if (rec.avatar) {
        await uploadImage(container, `${rec.id}-avatar.jpg`, rec.avatar);
        hasAvatar = true;
      }

      const entity = {
        partitionKey: PARTITION,
        rowKey: rec.id,
        nom: rec.nom || '',
        prenom: rec.prenom || '',
        telephone: rec.telephone || '',
        email: rec.email || '',
        ville: rec.ville || '',
        departement: rec.departement || '',
        region: rec.region || '',
        specialite: rec.specialite || '',
        commentaire: rec.commentaire || '',
        createdAt: Number(rec.createdAt) || Date.now(),
        consentDate: Number(rec.consentDate) || Date.now(),
        hasPhoto,
        hasAvatar
      };
      await table.upsertEntity(entity, 'Replace');
      context.res = { status: 200, body: { ok: true } };
    } catch (e) {
      context.res = { status: 500, body: { error: e.message } };
    }
    return;
  }

  if (req.method === 'DELETE') {
    const id = context.bindingData.id;
    if (!id) {
      context.res = { status: 400, body: { error: 'id manquant dans l\'URL.' } };
      return;
    }
    try {
      try { await table.deleteEntity(PARTITION, id); } catch (e) { /* déjà supprimée */ }
      const container = getContainerClient();
      await deleteImageSafe(container, `${id}-doc.jpg`);
      await deleteImageSafe(container, `${id}-avatar.jpg`);
      context.res = { status: 200, body: { ok: true } };
    } catch (e) {
      context.res = { status: 500, body: { error: e.message } };
    }
    return;
  }

  context.res = { status: 405, body: { error: 'Méthode non supportée.' } };
};

function entityToRecord(e) {
  return {
    id: e.rowKey,
    nom: e.nom || '',
    prenom: e.prenom || '',
    telephone: e.telephone || '',
    email: e.email || '',
    ville: e.ville || '',
    departement: e.departement || '',
    region: e.region || '',
    specialite: e.specialite || '',
    commentaire: e.commentaire || '',
    createdAt: Number(e.createdAt) || 0,
    consentDate: Number(e.consentDate) || 0,
    hasPhoto: !!e.hasPhoto,
    hasAvatar: !!e.hasAvatar
  };
}
