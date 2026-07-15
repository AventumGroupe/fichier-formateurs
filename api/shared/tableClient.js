const { TableClient } = require('@azure/data-tables');

const TABLE_NAME = 'formateurs';

function getTableClient() {
  const conn = process.env.AZURE_STORAGE_CONNECTION_STRING;
  if (!conn) throw new Error('AZURE_STORAGE_CONNECTION_STRING manquante dans la configuration.');
  return TableClient.fromConnectionString(conn, TABLE_NAME);
}

async function ensureTable(client) {
  try {
    await client.createTable();
  } catch (e) {
    // La table existe déjà : on ignore.
  }
}

module.exports = { getTableClient, ensureTable };
