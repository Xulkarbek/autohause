import { readFile } from "node:fs/promises";

const origin = (process.env.PUBLIC_SITE_URL || "https://autohause-6yh8.onrender.com").replace(/\/$/, "");
const escape = value => String(value ?? "").replace(/[&<>"']/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);
const json = value => JSON.stringify(value).replace(/</g, "\\u003c");
const templateUrl = new URL("./dist/index.html", import.meta.url);

export function seoMiddleware(getProducts) {
  return async (req, res, next) => {
    if (req.method !== "GET" || req.originalUrl.startsWith("/api")) return next();
    const path = req.path.replace(/\/$/, "") || "/";
    if (path === "/robots.txt") {
      return res.type("text/plain").send(`User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /profile\nDisallow: /admin/\nSitemap: ${origin}/sitemap.xml\n`);
    }
    if (path === "/sitemap.xml") {
      const model = getProducts();
      if (!model) return res.status(503).send("Catalog unavailable");
      const cars = await model.find().select("_id updatedAt").lean();
      const urls = ["/", "/products", ...cars.map(car => `/products/${car._id}`)];
      const entries = urls.map((p, i) => {
        const date = i >= 2 && cars[i - 2].updatedAt;
        return `<url><loc>${escape(origin + p)}</loc>${date ? `<lastmod>${new Date(date).toISOString()}</lastmod>` : ""}</url>`;
      }).join("");
      return res.type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries}</urlset>`);
    }
    if (path !== "/" && path !== "/products" && !/^\/products\/[a-f\d]{24}$/i.test(path)) return next();
    if (!req.headers.accept?.includes("text/html")) return next();
    const model = getProducts();
    let cars = [];
    let car = null;
    if (model) {
      if (path.startsWith("/products/")) {
        car = await model.findById(path.split("/")[2]).lean();
        if (!car) return res.status(404).type("html").send("<!doctype html><title>Avtomobil topilmadi</title><a href='/products'>AUTOHAUS katalogi</a>");
      } else {
        cars = await model.find().select("name brand price").sort({ createdAt: -1 }).lean();
      }
    } else if (path.startsWith("/products/")) {
      return res.status(503).send("Catalog unavailable");
    }
    const title = car ? `${car.name} — AUTOHAUS` : path === "/products" ? "Avtomobillar katalogi — AUTOHAUS" : "AUTOHAUS — Avtomobillar saloni, Toshkent";
    const description = car ? (car.description || `${car.name}, ${car.year || ""} · ${car.price || ""} so‘m. AUTOHAUS avtomobillar katalogi.`) : "AUTOHAUS Toshkent — avtomobillar saloni. Mashinalarni marka, model va narx bo‘yicha katalogdan toping. Автосалон AUTOHAUS в Ташкенте.";
    const canonical = origin + path;
    const structured = car ? {
      "@context": "https://schema.org", "@type": "Product", name: car.name,
      description, brand: { "@type": "Brand", name: car.brand },
      image: [car.product_img, car.image, ...(car.images || [])].filter(Boolean),
      offers: { "@type": "Offer", price: car.price, priceCurrency: "UZS", url: canonical }
    } : { "@context": "https://schema.org", "@type": "WebSite", name: "AUTOHAUS", url: origin + "/" };
    let html = await readFile(templateUrl, "utf8");
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escape(title)}</title>`);
    html = html.replace(/<meta\s+name="description"[\s\S]*?\/>/i, "");
    const head = `<meta name="description" content="${escape(description)}" /><link rel="canonical" href="${escape(canonical)}" /><meta property="og:title" content="${escape(title)}" /><meta property="og:description" content="${escape(description)}" /><meta property="og:url" content="${escape(canonical)}" /><script type="application/ld+json">${json(structured)}</script>`;
    html = html.replace("</head>", head + "</head>");
    const initial = car ? `<main><h1>${escape(car.name)}</h1><p>${escape(description)}</p><a href="/products">AUTOHAUS katalogi</a></main>` :
      `<main><h1>${escape(title)}</h1><p>${escape(description)}</p><a href="/products">Avtomobillar katalogi</a><ul>${cars.map(c => `<li><a href="/products/${c._id}">${escape(c.name)}</a></li>`).join("")}</ul></main>`;
    html = html.replace('<div id="root"></div>', `<div id="root">${initial}</div>`);
    return res.type("html").send(html);
  };
}
