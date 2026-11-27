import postgres from 'postgres';

function getConnectionString() {
  const hyperdrive = (globalThis as any).HYPERDRIVE;
  if (hyperdrive?.connectionString) {
    return hyperdrive.connectionString;
  }
  return process.env.DATABASE_URL || '';
}

const connectionString = getConnectionString();

export const db = postgres(connectionString, {
  prepare: false,
  max: 1,
});

export const sql = db;
export default db;