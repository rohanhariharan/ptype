import type { Metadata } from "next";
import Nav from "@/components/Nav";
import Footer from "@/components/Footer";

export const metadata: Metadata = {
  title: "ptype Not found",
  robots: { index: false, follow: false },
};

export default function NotFound() {
  return (
    <>
      <Nav />

      <main className="docpage">
        <header className="dochead">
          <div className="wrap">
            <h1 className="doctitle">Not found</h1>
            <p className="doclede">
              There is nothing at this address. The page may have moved, or the link may be wrong.
            </p>
          </div>
        </header>

        <div className="docbody">
          <div className="wrap">
            <div className="prose">
              <p>
                The <a href="/new">home page</a> explains what ptype builds. <a href="/proto">proto Agent</a>{" "}
                is the product, <a href="/docs">the docs</a> are the manual, and{" "}
                <a href="/docs#install">the docs</a> have the install.
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
