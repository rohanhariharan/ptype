import PtypeMark from "@/components/PtypeMark";
import s from "@/app/new/new.module.css";

export default function SiteNav({ active }: { active?: "proto" }) {
  return (
    <header className={s.nav}>
      <div className={s.navInner}>
        <a className={s.brand} href="/new" aria-label="ptype home">
          <PtypeMark className={s.mark} />
          <span>ptype</span>
        </a>
        <nav className={s.navLinks} aria-label="Primary">
          <a
            className={s.navProto}
            href="/proto"
            aria-current={active === "proto" ? "page" : undefined}
          >
            <img className={s.navProtoIcon} src="/brand/proto-agent-white.svg" alt="" width={20} height={20} />
            <span>proto Engine</span>
            <svg
              className={s.navProtoArrow}
              viewBox="0 0 14 14"
              width={14}
              height={14}
              aria-hidden="true"
              fill="none"
              stroke="currentColor"
              strokeWidth={1.6}
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M3.6 10.4 L10.4 3.6" />
              <path d="M5.1 3.6 H10.4 V8.9" />
            </svg>
          </a>
          <a href="/foragents">Docs</a>
        </nav>
      </div>
    </header>
  );
}
