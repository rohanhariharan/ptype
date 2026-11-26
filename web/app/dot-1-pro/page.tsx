import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";
import ProductShot from "@/components/ProductShot";
import styles from "./pro.module.css";

export const metadata: Metadata = {
  title: "Dot 1 Pro — ptype",
  description:
    "Dot 1 Pro is ptype's first inference device. 24 GB of LPDDR5X, a 77 TOPS Hexagon NPU and a 30-billion-parameter coding model resident in memory — running offline, in one block of aluminium, on mains power.",
  alternates: { canonical: "/dot-1-pro" },
  openGraph: {
    title: "Dot 1 Pro — ptype",
    description:
      "A 30B model on your desk. Nothing leaves it. 24 GB, 77 TOPS, no account, no telemetry.",
    url: "https://ptype.app/dot-1-pro",
    siteName: "ptype",
    type: "website",
  },
  robots: { index: true, follow: true },
};

const STATS: [string, string][] = [
  ["24 GB", "LPDDR5X at 4800 MHz. The model lives in memory, not in a queue."],
  ["77 TOPS", "Hexagon V79, for prefill, vision and everything compute-bound."],
  ["0 uploads", "No account, no telemetry, no always-listening microphone."],
];

const DECODE: [string, string, string][] = [
  ["Qwen3-Coder 30B-A3B", "19–20 GB", "1.5–2 tok/s"],
  ["Llama 3.1 8B", "4.8 GB", "~7.9 tok/s"],
  ["2B class", "~1.9 GB", "~20 tok/s"],
];

const BLOCK: [string, string][] = [
  ["Fins, not a fan grille", "The housing radiates what the silicon makes: 45–65 W sustained."],
  ["One Ethernet port", "Wired by choice. There is no reason for this to be on your Wi-Fi."],
  ["One power jack, one button", "No screen to unlock, no lights asking for attention."],
  ["The mark, stamped once", "Nine squares, embossed into the side, no larger than it needs to be."],
];

const INSIDE: [string, string][] = [
  ["Compute", "Qualcomm Dragonwing Q-8750, on a carrier board we designed"],
  ["NPU", "Hexagon V79 — 77 dense TOPS, 4-thread DSP"],
  ["CPU", "7–8× Oryon, up to 4.32 GHz"],
  ["GPU", "Adreno 8-series, up to 1.1 GHz"],
  ["Memory", "24 GB LPDDR5X, 4× 16-bit at 4800 MHz — 38.4 GB/s"],
  ["Storage", "UFS 4.0"],
  ["Resident model", "Qwen3-Coder 30B-A3B at Q4_K_M"],
  ["I/O", "USB 3.1 Gen 2 Type-C, PCIe Gen 3 ×2 — eGPU slot ships empty"],
  ["Wireless", "Wi-Fi 7, Bluetooth 6"],
  ["Power", "Mains, 45–65 W sustained, active cooling"],
  ["OS", "Linux, a minimal compositor, no account layer"],
];

const LIMITS: [string, string][] = [
  [
    "It will not chat faster than your laptop.",
    "The 30B decodes at one and a half to two tokens a second. That is the model working, not the machine failing.",
  ],
  [
    "It will not hold everything at once.",
    "An 8B model at a 128k context wants 17 GB of cache beside 4.8 GB of weights. Both do not fit in 24 GB, and no number of TOPS changes that.",
  ],
  [
    "It will not phone home.",
    "No account, no telemetry, no always-listening microphone. There is no upstream to send anything to, which is the point of the device.",
  ],
];

export default function Dot1ProPage() {
  return (
    <>
      <Nav />

      <main className={styles.page}>
        <section className={styles.hero}>
          <div className="wrap">
            <p className="kicker">Dot 1 · Pro</p>
            <h1 className={styles.title}>
              A 30B model
              <br />
              on your desk.
            </h1>
            <p className={styles.lede}>
              Dot 1 Pro holds the weights. Twenty-four gigabytes, a 77 TOPS Hexagon NPU and a
              thirty-billion-parameter coding model resident in memory — running on mains power,
              in one block of aluminium, with the network unplugged.
            </p>
          </div>

          <div className={`wrap ${styles.shotWrap}`}>
            <ProductShot
              className={styles.shot}
              alt="Dot 1 Pro: a machined aluminium block with deep cooling fins, one Ethernet port, one power jack and one power button."
            />
          </div>

          <div className="wrap">
            <dl className={styles.stats}>
              {STATS.map(([num, label]) => (
                <div key={num} className={styles.stat}>
                  <dt className={styles.statNum}>{num}</dt>
                  <dd className={styles.statLabel}>{label}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <div className={styles.copy}>
              <h2 className={styles.heading}>It is the model, not the connection.</h2>
              <p className={styles.body}>
                Every assistant you use is a thin client. It holds a conversation and borrows a
                brain from a building somewhere. Dot 1 Pro holds the brain. Pull the cable and the
                work continues, because there is nothing to wait for and nowhere for your code to
                go.
              </p>
              <p className={styles.body}>
                That changes what the machine is for. It is not answering questions while you sit
                in front of it; it is working a repository while you do something else, and it can
                be turned off when the work is finished.
              </p>
            </div>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <div className={styles.copy}>
              <h2 className={styles.heading}>What it holds, and what that costs.</h2>
              <p className={styles.body}>
                Decode speed is memory bandwidth divided by model size. That single line decides
                everything on a machine like this, so here is the arithmetic without the adjectives.
              </p>
            </div>

            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">Model</th>
                  <th scope="col">Resident at Q4</th>
                  <th scope="col">Decode</th>
                </tr>
              </thead>
              <tbody>
                {DECODE.map(([model, size, speed]) => (
                  <tr key={model}>
                    <th scope="row">{model}</th>
                    <td>{size}</td>
                    <td className={styles.num}>{speed}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <p className={styles.footnote}>
              No model on one bus is both large and fast. Dot 1 Pro buys capability, not
              conversation speed: a colleague that works through a repository while you are
              asleep, rather than a chatbot that finishes your sentence. The 77 TOPS buy prefill
              and vision — they do not buy tokens.
            </p>
          </div>
        </section>

        <section className={styles.section}>
          <div className={`wrap ${styles.split}`}>
            <div className={styles.copy}>
              <h2 className={styles.heading}>One button. One cable.</h2>
              <p className={styles.body}>
                A machine holding a thirty-billion-parameter model has to sit somewhere with mains
                power and a heat sink. So it is one chunk of machined aluminium, fins cut straight
                through the top, sitting on four rubber feet — the body is the cooler.
              </p>
            </div>

            <ul className={styles.list}>
              {BLOCK.map(([title, body]) => (
                <li key={title} className={styles.listItem}>
                  <h3 className={styles.listTitle}>{title}</h3>
                  <p className={styles.listBody}>{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>Inside.</h2>

            <dl className={styles.index}>
              {INSIDE.map(([key, value]) => (
                <div key={key} className={styles.indexRow}>
                  <dt className={styles.indexKey}>{key}</dt>
                  <dd className={styles.indexValue}>{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        </section>

        <section className={styles.section}>
          <div className="wrap">
            <h2 className={styles.heading}>What it will not do.</h2>

            <ul className={styles.points}>
              {LIMITS.map(([title, body]) => (
                <li key={title}>
                  <h3 className={styles.pointTitle}>{title}</h3>
                  <p className={styles.pointBody}>{body}</p>
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section className={styles.close}>
          <div className="wrap">
            <h2 className={styles.heading}>Pre-EVT. Nothing here is measured yet.</h2>
            <p className={styles.body}>
              These are targets on a board we have not drawn. The first silicon gates the numbers,
              and every figure on this page moves until it does. If you want one of the first
              units, say so.
            </p>

            <p className={styles.links}>
              <a className={styles.primary} href="mailto:hello@ptype.app?subject=Dot%201%20Pro">
                Request a unit
              </a>
              <a className={styles.ghost} href="/typecode">
                See the software
              </a>
            </p>
          </div>
        </section>
      </main>

      <Footer />
    </>
  );
}
