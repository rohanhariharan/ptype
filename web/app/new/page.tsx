import { redirect } from "next/navigation";

/** The editorial front page is retired. The site is two panes at /. */
export default function NewHome() {
  redirect("/");
}
