import { createServer } from 'node:http';
import { createHandler } from './http';
import { openStore } from './store';
import { loadProvider, persistProvider } from './llm';

const port = Number(process.env.PORT ?? 8787);
const dbPath = process.env.PTYPE_DB ?? 'ptype.db';
const store = openStore(dbPath);

// The model endpoint is the person's choice — remember it across restarts.
const savedProvider = store.getSetting('llm_provider');
if (savedProvider) {
  try {
    loadProvider(JSON.parse(savedProvider));
  } catch {
    /* corrupt setting — fall back to the default */
  }
}
persistProvider((p) => store.putSetting('llm_provider', JSON.stringify(p)));

createServer(createHandler(store)).listen(port, () => {
  console.log(`ptype api on http://localhost:${port} (db: ${dbPath})`);
});
