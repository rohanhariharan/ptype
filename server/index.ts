import { createServer } from 'node:http';
import { createHandler } from './http';
import { openStore } from './store';
import { getProvider, loadProvider, persistProvider } from './llm';
import { patchSettings, readSettings, seedSettings } from './settings';
import { installMemoryCli } from './memoryCli';
import { installTodoCli } from './chatTodoCli';
import { pruneChatTodos } from './chatTodos';
import * as auth from './auth';
import { startConductor } from './mesh';
import { startPorch } from './porch';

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
// The settings file wins: it is what the person (or an agent) edits by hand.
const fromFile = readSettings().model;
if (fromFile?.kind) {
  loadProvider({
    kind: fromFile.kind as 'ollama' | 'openai' | 'anthropic',
    url: fromFile.url,
    model: fromFile.model,
    apiKey: fromFile.apiKey,
  });
}
// The Google client is a settings file value too, so an agent can set it.
const googleFromFile = readSettings().auth?.google;
if (googleFromFile && (googleFromFile.clientId || googleFromFile.clientSecret)) {
  auth.setGoogleConfig(store, googleFromFile.clientId ?? '', googleFromFile.clientSecret ?? '');
}

// The file exists from the first run, so it can be opened (or edited by an
// agent) before anyone has touched the UI.
seedSettings({
  engine: { base: `http://${bind}:${port}` },
  model: {
    kind: getProvider().kind,
    url: getProvider().url,
    model: getProvider().model,
    apiKey: getProvider().apiKey ?? '',
  },
  chat: { systemPrompt: '', startPlaceholder: 'Ask Typecode to build something…' },
  auth: { google: { clientId: '', clientSecret: '' } },
});

persistProvider((p) => {
  store.putSetting('llm_provider', JSON.stringify(p));
  // Every path that changes the endpoint keeps the file in step.
  patchSettings({ model: { kind: p.kind, url: p.url, model: p.model, apiKey: p.apiKey } });
});

// The memory CLI is the agent's own notebook: write it out on every boot so it
// is always the current version, in the same place.
installMemoryCli();
installTodoCli();
pruneChatTodos();

createServer(createHandler(store)).listen(port, bind, () => {
  console.log(`ptype api on http://${bind}:${port} (db: ${dbPath})`);
});

// Porch: the LAN-facing lobby. Off unless asked for — a listener on the
// network is a decision, not a default.
if (process.env.PORCH === '1' || store.getSetting('porch_enabled') === '1') {
  void startPorch(store).catch((err) => console.error(`porch: ${(err as Error).message}`));
}

// Tachyon conductor: start the addressed agent when its task becomes ready.
startConductor(store);
