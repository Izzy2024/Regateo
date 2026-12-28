// Solo corre en /sitemap.xml, /p/*, /c/* y /tienda/* (ver `run_worker_first`).
// Sirve la SPA con el <head> que genera la API: título, canonical, OG y JSON-LD.
// Mismo host que el `connect-src` de public/_headers.
const API = "https://br-billowing-dust-behxjfvm-api.compute.c-9.us-east-2.aws.neon.tech";
const REPLACED =
  "title, meta[name=description], link[rel=canonical], meta[property^='og:'], meta[name^='twitter:']";

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    const upstream = await fetch(API + pathname, { signal: AbortSignal.timeout(8000) }).catch(
      () => null,
    );
    if (pathname === "/sitemap.xml") {
      return upstream ?? new Response("sitemap no disponible", { status: 502 });
    }

    const shell = await env.ASSETS.fetch(new URL("/", request.url));
    const head = upstream?.ok && (await upstream.text()).match(/<head>([\s\S]*?)<\/head>/)?.[1];
    if (!head) return shell;

    const page = new HTMLRewriter()
      .on(REPLACED, {
        element: (el) => {
          // Categorías y tiendas no traen imagen propia: se conserva la del sitio.
          if (el.getAttribute("property") === "og:image" && !head.includes("og:image")) return;
          el.remove();
        },
      })
      .on("head", {
        element: (el) => void el.append(head.replace('<meta charset="utf-8">', ""), { html: true }),
      })
      .transform(shell);
    const response = new Response(page.body, page);
    response.headers.delete("etag"); // el cuerpo ya no es el index.html original
    return response;
  },
};
