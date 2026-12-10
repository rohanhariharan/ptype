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
                The <a href="/new">home page</a> explains what ptype builds. <a href="/proto">proto Engine</a>{" "}
                is the product, <a href="/foragents">the reference</a> lists the API, and{" "}
                <a href="/proto">the product page</a> has the source.
              </p>
            </div>
          </div>
        </div>
      </main>

      <Footer />
    </>
  );
}
