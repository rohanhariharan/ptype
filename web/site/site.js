// The download circle opens out once you reach the end of the page.
const download = document.getElementById("get-whir");
if (download) {
  const atEnd = () => download.classList.toggle("open", innerHeight + scrollY >= document.documentElement.scrollHeight - 80);
  addEventListener("scroll", atEnd, { passive: true });
  addEventListener("resize", atEnd);
  addEventListener("load", atEnd);
  atEnd();
}
