import { useEffect, useState } from "react";
import type { NearbyRoom, PorchState } from "../lib/types";
import { api } from "../lib/api";

/**
 * Online is the room — and, when other Porches are around, the way to find
 * them. Discovery is a scan of the typecode0…9 names, so several Porches can
 * share one network without a coordinator.
 */
export default function Online({
  porch,
  busy,
  onStart,
  onStop,
  onAllow,
  onDeny,
  onKick,
  onRefresh,
  error,
}: {
  porch: PorchState | null;
  busy: string | null;
  onStart: () => void;
  onStop: () => void;
  onAllow: (id: string) => void;
  onDeny: (id: string) => void;
  onKick: (id: string) => void;
  onRefresh: () => void;
  error?: string | null;
}) {
  const [copied, setCopied] = useState<string | null>(null);
  const [rooms, setRooms] = useState<NearbyRoom[] | null>(null);
  const [scanning, setScanning] = useState(false);
  const [asking, setAsking] = useState<string | null>(null);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [name, setName] = useState(porch?.roomName ?? "");

  useEffect(() => setName(porch?.roomName ?? ""), [porch?.roomName]);

  async function scan() {
    setScanning(true);
    try {
      const found = await api.porchNearby(true);
      setRooms(found.rooms);
    } catch {
      setRooms([]);
    } finally {
      setScanning(false);
    }
  }

  useEffect(() => {
    void scan();
  }, []);

  async function copy(which: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(which);
      setTimeout(() => setCopied(null), 1600);
    } catch {
      /* the field is selectable anyway */
    }
  }

  if (!porch) {
    return (
      <div className="online">
        <div className="online-column">
          <h2 className="online-title">Online</h2>
          <p className="online-note">Reading the engine…</p>
        </div>
      </div>
    );
  }

  const knocking = porch.outbound;

  return (
    <div className="online">
      <div className="online-column">
        <h2 className="online-title">Online</h2>
        <p className="online-lede">
          {porch.enabled
            ? "The Porch is open. Everyone on your network can knock; you decide who gets in."
            : "Open the Porch and people on your network can ask to join. Nothing is listening until you do."}
        </p>

        {!porch.enabled ? (
          <>
            <p className="online-state">The Porch is closed</p>
            <button className="online-primary" type="button" onClick={onStart}>
              Start up a Porch
            </button>
            {error ? <p className="online-error">{error}</p> : null}
            <p className="online-note">
              Starting it opens one page on the local network. Your projects, chats and files stay on
              loopback and never answer there.
            </p>
          </>
        ) : (
          <>
            <h3 className="online-label">Room name</h3>
            <div className="online-address">
              <input
                className="online-name-input"
                value={name}
                aria-label="Room name"
                onChange={(event) => setName(event.target.value)}
                onBlur={() => {
                  if (name.trim() && name !== porch.roomName) void api.porchRename(name).then(() => onRefresh());
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") event.currentTarget.blur();
                }}
              />
            </div>

            <h3 className="online-label">Guests join at</h3>
            <div className="online-address">
              <span>{porch.url?.replace(/^https?:\/\//, "") ?? ""}</span>
              <button type="button" onClick={() => porch.url && void copy("url", porch.url)}>
                {copied === "url" ? "copied" : "copy"}
              </button>
            </div>

            <h3 className="online-label">Host link</h3>
            <p className="online-note">
              Proves a browser is the host. It carries this engine’s id and works only on this
              machine’s link.
            </p>
            <div className="online-address">
              <span className="truncate">{porch.hostUrl ?? ""}</span>
              <button type="button" onClick={() => porch.hostUrl && void copy("host", porch.hostUrl)}>
                {copied === "host" ? "copied" : "copy"}
              </button>
            </div>

            {porch.pending.length ? (
              <>
                <h3 className="online-label">Knocking</h3>
                <div className="online-list">
                  {porch.pending.map((request) => (
                    <div className="online-person" key={request.id}>
                      <span className="online-avatar" style={{ background: `hsl(${request.hue} 58% 80%)` }}>
                        {request.initials}
                      </span>
                      <span className="online-handle">@{request.handle}</span>
                      <div className="online-answer">
                        <button
                          type="button"
                          className="online-deny"
                          disabled={busy === request.id}
                          onClick={() => onDeny(request.id)}
                        >
                          Deny
                        </button>
                        <button
                          type="button"
                          className="online-allow"
                          disabled={busy === request.id}
                          onClick={() => onAllow(request.id)}
                        >
                          Allow
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            ) : null}

            <h3 className="online-label">In the Porch</h3>
            {porch.guests.length ? (
              <div className="online-list">
                {porch.guests.map((guest) => (
                  <div className="online-person" key={guest.id}>
                    <span className="online-avatar" style={{ background: `hsl(${guest.hue} 58% 80%)` }}>
                      {guest.initials}
                    </span>
                    <span className="online-handle">@{guest.handle}</span>
                    <button type="button" className="online-kick" onClick={() => onKick(guest.id)}>
                      Remove
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="online-note">Nobody is in yet.</p>
            )}

            <button className="online-stop" type="button" onClick={onStop}>
              Close the Porch
            </button>
          </>
        )}

        {/* ------------------------------------------------ nearby porches --- */}
        <div className="online-nearby">
          <h3 className="online-label online-nearby-head">
            Porches nearby
            <button type="button" className="online-rescan" onClick={() => void scan()} disabled={scanning}>
              {scanning ? "looking…" : "look again"}
            </button>
          </h3>

          {knocking ? (
            <div className="online-callout">
              <p className="online-callout-line">
                {knocking.status === "pending"
                  ? `Knocking on ${knocking.room} — waiting for @${knocking.host} to answer.`
                  : knocking.status === "allowed"
                    ? `You’re in ${knocking.room}.`
                    : knocking.status === "denied"
                      ? `@${knocking.host} did not let you in.`
                      : "That knock expired."}
              </p>
              {knocking.status !== "allowed" ? (
                <button
                  type="button"
                  className="online-deny"
                  onClick={() => {
                    void api.porchLeave().then(onRefresh);
                  }}
                >
                  Stop knocking
                </button>
              ) : null}
            </div>
          ) : null}

          {rooms === null ? (
            <p className="online-note">Looking for other Porches…</p>
          ) : rooms.length === 0 ? (
            <p className="online-note">No other Porches answering on this network.</p>
          ) : (
            <div className="online-list">
              {rooms.map((room) => (
                <div className="online-room" key={room.name}>
                  <div className="online-room-head">
                    <span className="online-room-name">{room.room}</span>
                    <span className="online-room-host">@{room.host}</span>
                  </div>
                  {asking === room.url ? (
                    <div className="online-confirm">
                      <span className="online-confirm-q">Join this Porch?</span>
                      <div className="online-answer">
                        <button type="button" className="online-deny" onClick={() => setAsking(null)}>
                          No
                        </button>
                        <button
                          type="button"
                          className="online-allow"
                          onClick={() => {
                            setJoinError(null);
                            void api
                              .porchJoin(room.url)
                              .then(() => {
                                setAsking(null);
                                onRefresh();
                              })
                              .catch((err) => {
                                setJoinError(err instanceof Error ? err.message : "Could not knock.");
                                setAsking(null);
                              });
                          }}
                        >
                          Yes
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button type="button" className="online-room-join" onClick={() => setAsking(room.url)}>
                      Join
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {joinError ? <p className="online-error">{joinError}</p> : null}
        </div>
      </div>
    </div>
  );
}
