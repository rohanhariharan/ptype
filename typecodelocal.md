# typecode.local — product & business plan

_Drafted 27 October 2026 · status: prototype · owner: Rohan · related: [FEATURES-AND-PRICING.md](FEATURES-AND-PRICING.md)_

## One line

A guest opens `typecode.local` on the office Wi-Fi, enters a code, and works with the agent running on your machine. No account, no cloud, nothing leaves the network.

## Why this is the commercial wedge

Typecode today is a single-player product. **typecode.local is the first feature that needs more than one person**, which is what turns a $20 individual plan into Team seats. It is also the only story a privacy-sensitive buyer cannot get from a cloud agent: the work happens on a machine they own, on a network they control.

Three properties make it unusually good business:

- **Zero marginal cost.** The guest's tokens run on the host's machine or the host's model key. We host nothing.
- **Visible upgrade moment.** One person can use Typecode forever for free. The moment a second person needs in, there is a reason to pay.
- **Already demonstrable.** The room, the agent list and the action wall exist today as a simulation, so the pitch does not require a finished engine.

## What exists today (27 Oct 2026)

| Surface | State |
| --- | --- |
| Guest room: code entry, centered agent thread, action rail | Working, hand-built prototype (`scripts/typecode-local.mjs`) |
| Agent presence list: name, person, IP, live activity | Working, but the agents are fabricated |
| Agent switching: per-agent thread, wall, composer | Working |
| Six-character code, rotate, clear | Working |
| `typecode.local` over mDNS, port 80 | Working on macOS only |
| Owner console (guests, code, transcript) | Separate page at `127.0.0.1/owner` |
| QR on the entry screen | Placeholder, not a real link |
| Replies and actions | **Simulated.** No engine connection |

The gap between this and a release is not visual. It is the gateway, the trust model, and the packaging.

## v1 scope: what "release" means

**In scope**

- One hub per network, started and stopped from inside Typecode.
- Any number of guests join by QR or code; owner approves the first join and can revoke.
- Each guest talks to an agent, sees that agent's live actions, and nothing else.
- Chat-only: no filesystem tools, no `/api`, no `/mcp`, no project files exposed.
- macOS and Windows.
- Owner panel in the app: who is connected, what they are doing, rotate code, revoke, stop sharing.

**Out of scope for v1**

- Tachyon compute sharing and task offload.
- Off-LAN access or a hosted relay.
- Per-guest project read access.
- Linux mDNS (fast follow, not a blocker).
- Billing enforcement inside the app.

## Roadmap

Focused timeline assumes this is the main build. Dates are targets, not commitments.

| Phase | Window (focused) | Deliverable | Exit criteria |
| --- | --- | --- | --- |
| **0 · Demo** | 27–31 Oct | Real QR, clean join page, three seeded agents, the room as it stands | Five people join unaided; median time to first message under 30 seconds |
| **1 · Bridge** | 2–13 Nov | Guest gateway: engine events mapped to the room's actions, threads and status. A real run appears live | A real Pip run shows up in the room within one second; no engine route is reachable from a guest |
| **2 · Trust & multi-agent** | 16–27 Nov | Approval, revoke, scopes, rate limits, per-guest sessions, queueing, persistence of the agent registry | Security checklist passes; three guests working at once without cross-talk |
| **3 · Owner panel & transport** | 30 Nov–11 Dec | Share panel inside Typecode; port fallback; Windows mDNS; mobile layout for the rail | Start/stop from the app; a guest joins from a Windows laptop and a phone |
| **4 · Release** | 14–18 Dec | Feature flag, docs page, pricing page with Team, commercial licence, notarized build | Team plan purchasable; docs live; first external guest on a clean network |

**Part-time pace** (2–3 days a week, alongside school): add roughly six to eight weeks. Demo still lands this week; bridge slips to late November; release lands late February 2027.

**MVP cut**, if a date matters more than completeness: macOS only, a single shared host agent (no switching), no persistence. That removes three to four days from phase 2 and two from phase 3, and lands mid-to-late November.

## Pricing and packaging

| Tier | Price | What sharing means there |
| --- | --- | --- |
| Base | $0 | Nothing. One person, one machine |
| Spark | $5/mo | Nothing. Sharing is not an individual feature |
| Pro | $20/mo | Nothing, or a single guest for evaluation |
| **Team** | **$15/seat/mo, 3-seat minimum** *(proposed)* | typecode.local, owner controls, per-guest sessions, shared code |
| Enterprise | Custom | On-prem hub, SSO, audit, fleet management |

typecode.local is not sold separately. It is the reason Team exists. The pricing page currently has no Team column, so **phase 4 has a hard dependency on adding it** — otherwise the feature ships without a way to buy it.

## Metrics for the first 60 days

- **Time to join** under 30 seconds, without help.
- **60%** of guests send two or more messages.
- **30%** of hosts start a second sharing session within seven days.
- **One Team conversion per ten demos**, or the price is wrong.
- **Zero** guest-reachable engine endpoints, confirmed by test.

## Risks

| Risk | Mitigation |
| --- | --- |
| A guest reaches engine routes (`/api`, `/mcp`, `/api/fs`) | Separate gateway process; guests never proxy through the engine; deny-by-default test in CI |
| Guest prompt injects the agent into filesystem or memory work | Chat-only tool set; no write tools; memory writes disabled for guest turns |
| mDNS is unreliable on Windows and corporate Wi-Fi | Always show a real URL and IP fallback; the QR encodes host and port, not just the name |
| Port 80 unavailable | Fall back to `:8787` and display the full URL; never silently fail |
| Support burden on the host | One-page troubleshooting, code rotation, and a visible "stop sharing" control |
| Scope creep into Tachyon | v1 explicitly excludes compute sharing; revisit only after Team revenue |

## Open decisions

1. **One shared host agent, or one agent per guest?** Per-guest is better product and costs three to four extra days in phase 2. The current UI already implies per-guest.
2. **Approval on join?** Recommended yes, one click, even though the code is the gate.
3. **Transcript retention.** Recommended: in memory, discarded when the guest leaves, never written to the ledger.
4. **Do we require a paid plan to share?** Recommended: sharing is the paid hook, not a free feature; otherwise Team has nothing of its own.
5. **Team price and minimum.** $15/seat with a three-seat floor is a hypothesis; validate during phase 0.

## Kill criteria

If fewer than three of the first five demo guests ask to use it again within a week, stop building the network layer. The signal would be that people want a better single-player Typecode, not a shared one, and the effort belongs in sync and hosted models instead.
