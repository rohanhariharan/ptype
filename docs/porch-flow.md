# Porch — the main flow

Porch is the room people on your network join. This document is the plan for how
it works end to end; the lobby (a knock, a face, allow/deny) is built, everything
past it is not.

Two rules hold everywhere below:

1. **The engine API never answers on the network.** It stays on `127.0.0.1`. The
   LAN listener serves pages and status only — no projects, no chats, no tools.
2. **The host secret never leaves the engine.** It signs; it is never transmitted.

---

## Cast

| thing | what it is | lifetime |
|---|---|---|
| **host** | the machine that owns the Porch | as long as the engine runs |
| **knock** | a request to join, carrying a handle | 2 minutes, or until answered |
| **session** | an admitted guest, with its own token | until kicked, idle, or the room closes |
| **room** | the open/closed state of the Porch | until the host closes it |

## The flow

```
host opens the Porch          LAN listener starts, mDNS claims ptype.local
        │
guest opens ptype.local    join page: handle only
        │
        ├── POST /join        knock created, status = pending
        │
host sees the knock           toast in the app + row in the Online tab
        │
        ├── Allow             status = allowed, session minted, cookie set
        └── Deny              status = denied, guest sees "not this time"
        │
guest lands in the room       "You are in" — the room itself is M2
        │
        ├── guest leaves      session ends, row removed
        ├── host kicks        session ends, token stops verifying
        └── host closes       every session ends, pending knocks expire
```

## Many Porches on one network

Porch is no longer one room per network. Each host claims the first free name in
`ptype0.local … ptype9.local` and advertises it over Bonjour:

```
host A ── ptype0.local:8788   "Rohan’s Porch"
host B ── ptype1.local:8788   "Studio"
```

**Claiming (DHCP-shaped).** On open, the host walks the list. A name that still
answers belongs to somebody else; the first name that does not answer is claimed
and registered. Port 8788 is the contract; the name is what varies.

**Discovery.** `GET /api/porch/hello` on a claimed name returns:

```json
{ "v": 1, "name": "ptype1", "host": "sam", "room": "Studio", "open": true, "port": 8788 }
```

Discovery is a **Bonjour browse**: each host advertises `_ptype._tcp`, so one
`dns-sd -B` lists every Porch on the link and `dns-sd -L` resolves each to its
host and port. The app then asks each one for `/api/porch/hello` and keeps the
rooms whose payload claims the name it resolved — a stale record can't invent a
phantom room. The ten-name DNS scan remains as the fallback for anything Bonjour
can't answer (or when `PORCH_MDNS=0`). Results are cached briefly; "look again"
forces a fresh browse.

**Joining from inside the app.** Clicking a room asks `Join this Porch?`. Yes
posts to *that* host's `/join` with this machine's handle, so the other host gets
an ordinary knock in its toast. This machine then polls that host's `/status`
and the Online tab shows *knocking → in → denied/expired*.

## States

```
        ┌─────────┐  answer: allow   ┌──────────┐  leave / kick   ┌────────┐
knock ─►│ pending │─────────────────►│ session  │────────────────►│  gone  │
        └────┬────┘                  └──────────┘                 └────────┘
             │ answer: deny
             ▼
        ┌─────────┐
        │ denied  │
        └─────────┘
             ▲
             │ 2 min, no answer
        ┌─────────┐
        │ expired │
        └─────────┘
```

`denied` and `expired` are terminal and visible to the guest, so a page never
waits forever on a host who walked away.

## Where state lives

| state | today | next |
|---|---|---|
| host id | engine DB (`porch_host_id`) | same |
| host secret | engine DB (`porch_secret`), never sent | same, or Keychain |
| room open/closed | memory | memory |
| knocks | memory | memory |
| sessions | **not implemented** — a session is just an `allowed` knock | memory, with `lastSeen` |
| guest token | **not implemented** — `GUEST_COOKIE` is declared and unused | `HMAC(secret, "guest:" + requestId)` in an `HttpOnly` cookie |

Anything in memory dies with the process, which is the right default: quitting the
app closes the Porch and every session in it.

## Tokens

| token | who has it | proves | signed with |
|---|---|---|---|
| host cookie | a browser that opened `ptype.local/host?uuid=…` | "this browser may act as the host" | `HMAC(secret, "host:" + hostId)` |
| guest token (M2) | an admitted guest | "this browser is session N" | `HMAC(secret, "guest:" + sessionId)` |

Both are **derived** values. The secret is only ever the key.

The session must also exist as a **row**. A valid signature is not enough: if the
row is gone, the request is refused. That is what makes a kick instant instead of
"wait for the cookie to expire".

## The connection

Knocking is HTTP polling — good enough for "is there an answer yet". A session
cannot be: a room needs to push (someone joined, a message, you were removed),
and polling for that is a chat app with a stutter.

**One hub, not a mesh.**

```
guest browser ──ws──► LAN listener :8788 ──┐
                                           ├── room hub (engine memory)
host app ─────ws──► loopback :8787 ────────┘
```

The engine is the room. Guests never talk to each other, and nothing outside
the machine can open a socket to the app. That keeps one place that knows who is
in, one place that decides what they see, and no guest learning another guest's
IP from a peer connection.

**Handshake.** Not the session token in the query string — that leaks into logs,
history and `Referer`. Instead:

1. Guest has the cookie from Allow.
2. `POST /ticket` on the LAN listener → `{ticket, expires}` — single use, 30s.
3. `wss://…/room?ticket=…` upgrades; the ticket is burnt on first use.
4. The host app does the same dance against loopback, so both ends of the hub use
   one path.

**Frames.** JSON, small, versioned:

```
{t:'hello',  you:{id,handle,initials,hue}, room:{name,host}, seq}
{t:'presence', joined?:[…], left?:[…]}          // who is here now
{t:'msg',    id, from, text, at}                 // chat, the first payload
{t:'typing', from, on}
{t:'bye',    reason:'kicked'|'closed'|'idle'}
```

Server assigns `seq`. A client that sees a gap reloads presence rather than
guessing what it missed.

**Lifecycle.** Connect → heartbeat every 20s → 60s of silence drops the socket
and marks the session idle → 30 minutes idle removes the row. Kick sends `bye`
and closes; closing the Porch closes every socket before the listener stops.

**Limits, before anyone asks.** 24 sessions a room, 8 KB a frame, 10 frames a
second per session, 200 messages kept in the room's scrollback. A guest that
exceeds any of these gets `bye` — silence is worse than a reason.

**What the socket never carries:** tool calls, file reads, engine API calls,
anything about projects. It carries presence and what the room decides to show.
The listener's routes stay a fixed, enumerable list.

**Why not WebRTC.** It buys nothing here: everyone is on the same link, so there
is no NAT to traverse, and peer connections would hand guests each other's
addresses. It also drags in DTLS and signalling for a problem we do not have.

**Why not long-poll.** It works, and it is what knocking uses, but a kick then
takes up to one poll to arrive and every message costs a request. A room that
cannot remove someone promptly is not moderating anything.

## Build order for the connection

1. `POST /ticket` + WS endpoint on the LAN listener, echoing frames back.
2. Room hub in the engine (sessions map, presence, fan-out) + loopback WS for the app.
3. Chat frames — the first real payload the room carries.
4. Reconnect, idle expiry, the limits above.
5. The visual layer reads the hub: rooms from discovery, people from presence.

## What a session may do

Today: nothing. The guest page says *"You are in — rooms are not built yet."*

M3 and beyond: presence in one room, then messages in that room.

Never, in any milestone: read the filesystem, call the engine API, start agents,
or reach the loopback port. The LAN listener has no route that talks to the
engine's data. If Porch ever needs something from the engine, it goes through an
explicitly enumerated route in the listener, not a proxy.

## Context: one room, many sessions

Yes — and the split is forced by the topology. The hub can address exactly two
things: the room, or one socket. So there are exactly two scopes.

| | room context | session context |
|---|---|---|
| holds | broadcast transcript, presence, system events, room metadata | that person's own asks, drafts, view state |
| seen by | everyone who is in | only its owner |
| survives | the room | its session |
| written to by | anyone, by broadcasting | only its owner |

**A turn reads downward, never sideways.** When someone asks something, the
engine builds the turn from: the room context, plus *their* session context,
plus the ask. It never reads another session, and it never reads the host's
private thread unless the host is the one asking.

**The leak rule that matters.** If a private answer becomes a shared message, it
is re-rendered *from the room context*, not from the turn that produced it.
Otherwise a question asked privately — "what's the file with the API key in it" —
ends up baked into a broadcast answer and the transcript now carries the private
context forever.

**What a new joiner inherits.** The room context, up to the scrollback cap
(200 messages). Not presence history, not anyone's session. That is the whole
value of a shared context: you arrive knowing what the room has been doing.

**Leave, kick, close.** Leaving or being kicked drops the session context with
the socket. The room keeps the public record. Closing the Porch ends both.

**Who pays.** If the room's context is handed to a model on every turn, the host
is paying for everyone's messages. Either the room runs on the host's model with
a budget per room, or each session brings its own model and the room context is
read-only input to it. That is a pricing decision, not a technical one, and it
changes what "shared context" costs to keep.

**Open.** Can a guest prompt the host's agent at all, or does a guest only talk
to people? If guests can prompt it, the agent's replies are room events and the
transcript becomes an agent log as much as a chat; if not, each session runs its
own agent and the room is only people. These are different products.

## Moderation

| verb | transition | scope |
|---|---|---|
| Deny | `pending → denied` | one knock |
| Allow | `pending → allowed` + session | one knock |
| Kick | `session → gone` (row deleted) | one session |
| Close the Porch | all sessions gone, pending knocks expire, listener stops | everything |

Close is the only destructive one, and it must say so before it runs.

## Failure modes to design against

- **Host quits with guests in.** Listener stops, everyone is dropped. The guest
  page should say the Porch closed, not hang.
- **Guest closes the tab.** The session row goes idle; after ~30 minutes it is
  removed. Presence should not accumulate ghosts.
- **Two copies of the app.** The second one cannot bind `:8788`. It must say so
  plainly rather than quietly showing an empty Porch. (The app surfaces the
  engine's 409 today.)
- **The network goes away.** mDNS name drops; the IP still works. Nothing should
  depend on the name resolving.
- **A guest brute-forces handles.** Handles are not identity; one live knock per
  handle, and rate-limit per address at M2.

## Decisions needed

1. **Who is a guest?** A handle typed on the join page (today), or a signed-in
   proto Agent account? Accounts give a real avatar and a stable id across sessions;
   handles give a zero-friction knock. Proposal: handle now, account optional,
   and an account upgrades the session in place.
2. **One room or many?** Everything above assumes one implicit room per Porch.
   Multiple rooms means rooms get names, ids and their own membership.
3. **Open door or code?** Today anyone on the network can knock and the host
   answers. A short code (like the old prototype) trades a click for quiet.
4. **What is in a room?** Chat only? Shared files? A view of what the host's agent
   is doing? This decides M3, and it is the only part that needs new UI beyond the
   room shell.
5. **Does the host appear as a participant?** The tab-bar row assumes yes.

## Milestones

- **M1 — lobby (done).** Join page, knock, toast, allow/deny, host link, kick,
  close, presence in the tab bar.
- **M2 — sessions.** Guest token, session rows, idle expiry, a real room page
  behind the token, close/quit handled honestly.
- **M3 — the room.** Whatever decision 4 says. Chat is the smallest useful answer.
- **M4 — moderation surface.** The host's room view: who is in, kick, mute, end
  session. Everything the API already models, made visible.
- **M5 — persistence and identity.** Sessions survive an engine restart if the
  room is reopened; guests with accounts show real avatars.
