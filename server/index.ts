import { createServer } from 'node:http';
import { createHandler } from './http';
import { openStore } from './store';

const port = Number(process.env.PORT ?? 8787);
const dbPath = process.env.PTYPE_DB ?? 'ptype.db';
const store = openStore(dbPath);

createServer(createHandler(store)).listen(port, () => {
  console.log(`ptype api on http://localhost:${port} (db: ${dbPath})`);
});
