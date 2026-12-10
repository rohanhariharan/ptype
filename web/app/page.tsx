import { redirect } from "next/navigation";

/** There is one site. The old front page is retired; /new is it. */
export default function Home() {
  redirect("/new");
}
