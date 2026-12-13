# north star

A working mockup of the assistant interaction: one question, the loop that
searches what you allowed, an answer card with a map, an action, and a receipt.

Everything here is canned. No connectors, no model, no network. The point is to
agree on the shape of the moment before building the retrieval behind it.

Open it:

```sh
cd reader
FOREWORD_MOCK=1 npx electron .        # in the app's own window
```

or just open `mockups/north-star.html` in a browser. Query params help for
captures: `?run=1` plays the loop on load, `?theme=dark`, `?q=where are my keys`.

## What it shows

| moment | what happens |
| --- | --- |
| ask | the question is set in Baskerville, the composer collapses to a stop button |
| loop | steps appear one at a time: reading Mail, reading Messages, checking they agree. Each spins, then resolves to a tick or a dash with a count |
| sources | matched messages slide in with the address marked; the winning hit is tinted |
| fold | when the answer lands the loop folds into one line — *Read Mail and Messages · 2 references · 5.7s* — and reopens on click |
| answer | the provenance sentence types itself, then address, quote, map (route draws, pin drops), estimate |
| action | Send to Phone opens a LAN pairing block: QR, waiting pulse, then *Sent* |
| receipt | two source glyphs and a reference count; opening it lists the actual messages, each with a timestamp and Open |
| refusal | ask something the sources cannot answer and the trace shows misses, then a plain verdict with no map and no action |

The refusal path is deliberate: a miss is a finished answer, not an apology, and
the empty trace is the receipt.

## Still open

- the map is stylised and offline; a real one is a network dependency
- Send to Phone is simulated; the real transport is undecided (LAN QR, Messages
  to self, clipboard)
- the ETA is a straight-line estimate, marked `≈`
