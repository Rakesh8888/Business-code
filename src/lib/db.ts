import postgres from 'postgres';

function getConnectionString() {
  // Hyperdrive ఇస్తే దాన్నే వాడు, లేకపోతే DATABASE_URL వాడు
  const hyperdrive = (globalThis as any).HYPERDRIVE;
  if (hyperdrive?.connectionString) {
    return hyperdrive.connectionString;
  }
  return process.env.DATABASE_URL || '';
}

const connectionString = getConnectionString();

export const sql = postgres(connectionString, {
  prepare: false,
  max: 1,
});

export default sql;