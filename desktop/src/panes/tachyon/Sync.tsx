/** Tachyon / Sync — topology. Local-first today: the engine holds the ledger and
 *  relays events, nothing leaves the machine. Remote sync is additive, not required. */
export default function Sync() {
  return (
    <div className="page-inner stack">
      <div className="page-head">
        <h1 className="page-title">Sync</h1>
      </div>

      <div className="grid-2">
        <div className="panel pad">
          <div className="rows" style={{ marginTop: 10 }}>
            <div className="rowline">
              <div className="grow">
                <div className="t">This engine</div>
                <div className="d">ledger / event bus / MCP endpoint / SSE</div>
              </div>
            </div>
          </div>
        </div>
        <div className="panel pad">
          <div className="rows" style={{ marginTop: 10 }}>
            <div className="rowline">
              <div className="grow">
                <div className="t">ptype server</div>
                <div className="d">merge ledgers across machines, relay events</div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
