import { createServer } from 'node:http';
import { createHandler } from './http';
import { openStore } from './store';
import { loadProvider, persistProvider } from './llm';
import { startConductor } from './mesh';

// A local console should never disappear because an async task was abandoned
// mid-flight. Log the failure (the engine log catches stderr) and keep the
// server alive; the run itself already has its own error state.
process.on('unhandledRejection', (reason) => {
  const detail = reason instanceof Error ? reason.stack ?? reason.message : String(reason);
  console.error(`ptype: unhandled rejection: ${detail}`);
});

const port = Number(process.env.PORT ?? 8787);
const bind = process.env.PTYPE_HOST ?? '127.0.0.1';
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

createServer(createHandler(store)).listen(port, bind, () => {
  console.log(`ptype api on http://${bind}:${port} (db: ${dbPath})`);
});

// Tachyon conductor: start the addressed agent when its task becomes ready.
startConductor(store);
