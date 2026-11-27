import postgres from 'postgres';

function getConnectionString() {
  const hyperdrive = (globalThis as any).HYPERDRIVE;
  if (hyperdrive?.connectionString) {
    return hyperdrive.connectionString;
  }
  return process.env.DATABASE_URL || '';
}

const client = postgres(getConnectionString(), {
  prepare: false,
  max: 1,
});

// db() అని పిలిచినా పనిచేస్తుంది, db`SELECT` అని వాడినా పనిచేస్తుంది
export function db(...args: any[]) {
  if (args.length === 0) {
    return client;
  }
  return (client as any)(...args);
}

export const sql = client;
export default db;