import { describe, expect, test } from "bun:test";
import {
  canonicalGalaxyKey,
  canonicalIphoneKey,
  deriveIdentity,
  extractBtu,
  extractColor,
  extractSeer,
  inferBrandFromFamily,
  looksLikeModelToken,
  normalizeGtin,
} from "./matching";

const key = (title: string, storeSlug = "test", gtin?: string): string =>
  deriveIdentity({ title, storeSlug, gtin }).matchKey;

const identity = (title: string, storeSlug = "test") =>
  deriveIdentity({ title, storeSlug });

describe("iPhone: canonical family matching", () => {
  test("iPhone 17 512GB matches across stores even when one omits Apple", () => {
    expect(key("iPhone 17 512GB", "panafoto")).toBe(key("Apple iPhone 17 512GB", "multimax"));
  });

  test("iPhone 17 512GB is indexed under apple::iphone-17-512gb", () => {
    expect(key("iPhone 17 512GB", "panafoto")).toBe("apple::iphone-17-512gb");
  });

  test("iPhone 16 colors match (Titan Rosa vs Teal)", () => {
    expect(key("iPhone 16 128GB Rosa", "titan")).toBe(key("iPhone 16 128GB Teal", "titan"));
  });

  test("iPhone 16 SF suffix is not part of the key", () => {
    expect(key("iPhone 16 128GB SF", "titan")).toBe(key("iPhone 16 128GB Rosa", "titan"));
  });

  test("iPhone 17 Pro never matches iPhone 17", () => {
    expect(key("iPhone 17 Pro 256GB", "panafoto")).not.toBe(key("iPhone 17 256GB", "multimax"));
  });

  test("iPhone 17 Pro Max never matches iPhone 17 Pro", () => {
    expect(key("iPhone 17 Pro Max 512GB", "panafoto")).not.toBe(
      key("iPhone 17 Pro 512GB", "multimax")
    );
  });

  test("iPhone 17 256GB never matches iPhone 17 512GB", () => {
    expect(key("iPhone 17 256GB", "panafoto")).not.toBe(key("iPhone 17 512GB", "panafoto"));
  });

  test("iPhone 16e is a different tier than iPhone 16", () => {
    expect(key("iPhone 16E 128GB", "panafoto")).not.toBe(key("iPhone 16 128GB", "panafoto"));
  });

  test("iPhone 16 Plus is a different tier", () => {
    expect(key("iPhone 16 Plus 256GB", "panafoto")).not.toBe(key("iPhone 16 256GB", "panafoto"));
  });

  test("iPhone Air is a different tier", () => {
    expect(key("iPhone 17 Air 256GB", "panafoto")).not.toBe(key("iPhone 17 256GB", "panafoto"));
  });

  test("case/accessory for an iPhone never matches the phone", () => {
    expect(key("Funda iPhone 17 512GB", "panafoto")).not.toBe(key("iPhone 17 512GB", "panafoto"));
  });

  test("iPhone without storage cannot use the canonical key", () => {
    expect(canonicalIphoneKey("iPhone 17")).toBeNull();
  });

  test("generic 5G/E-SIM commercial noise does not change the iPhone key", () => {
    expect(key("iPhone 16 128GB 5G E-SIM Liberado", "titan")).toBe(
      key("iPhone 16 128GB Rosa", "titan")
    );
  });
});

describe("Samsung Galaxy: canonical family matching", () => {
  test("Galaxy S25 FE 512GB matches across stores", () => {
    expect(key("Galaxy S25 FE 512GB", "panafoto")).toBe(
      key("Samsung Galaxy S25 FE 512GB", "multimax")
    );
  });

  test("Galaxy S25 FE key is canonical", () => {
    expect(key("Galaxy S25 FE 512GB", "panafoto")).toBe("samsung::galaxy-s25-fe-512gb");
  });

  test("Galaxy S25 FE never matches Galaxy S25", () => {
    expect(key("Galaxy S25 FE 512GB", "panafoto")).not.toBe(key("Galaxy S25 256GB", "panafoto"));
  });

  test("Galaxy S25 Ultra never matches Galaxy S25", () => {
    expect(key("Galaxy S25 Ultra 512GB", "panafoto")).not.toBe(
      key("Galaxy S25 512GB", "panafoto")
    );
  });

  test("Galaxy S25 256GB never matches 512GB", () => {
    expect(key("Galaxy S25 256GB", "panafoto")).not.toBe(key("Galaxy S25 512GB", "panafoto"));
  });

  test("Galaxy S25+ equals Galaxy S25 Plus", () => {
    expect(key("Galaxy S25+ 256GB", "panafoto")).toBe(key("Galaxy S25 Plus 256GB", "panafoto"));
  });

  test("Galaxy Z Flip 6 has its own key", () => {
    expect(key("Galaxy Z Flip 6 256GB", "panafoto")).toBe("samsung::galaxy-z6-flip-256gb");
  });

  test("Galaxy Z Fold 6 never matches Galaxy Z Flip 6", () => {
    expect(key("Galaxy Z Fold 6 256GB", "panafoto")).not.toBe(
      key("Galaxy Z Flip 6 256GB", "panafoto")
    );
  });

  test("Galaxy A56 5G is canonical", () => {
    expect(key("Galaxy A56 5G 128GB", "panafoto")).toBe("samsung::galaxy-a56-128gb");
  });

  test("Samsung A17 without the Galaxy word still uses the canonical phone key", () => {
    expect(key("Celular Samsung A17 128GB 5G", "panafoto")).toBe(
      key("Samsung Galaxy A17 128GB", "multimax")
    );
  });

  test("Samsung A-series without phone cues is not forced into a phone key", () => {
    expect(canonicalGalaxyKey("Samsung A17 128GB")).toBe("samsung::galaxy-a17-128gb");
    expect(canonicalGalaxyKey("Samsung A17 Televisor")).toBeNull();
  });

  test("Galaxy without storage cannot use the canonical key", () => {
    expect(canonicalGalaxyKey("Galaxy S25 FE")).toBeNull();
  });

  test("storage is detected next to an explicit RAM spec", () => {
    expect(key("Celular Samsung Galaxy A37 128 GB 8 GB RAM Verde Oscuro", "titan")).toBe(
      "samsung::galaxy-a37-128gb"
    );
    expect(key("Celular Samsung A17 4GB RAM 128GB Azul Claro", "titan")).toBe(
      key("Samsung Galaxy A17 128GB", "panafoto")
    );
  });

  test("Galaxy colors do not change the key", () => {
    expect(key("Galaxy S25 256GB Negro", "titan")).toBe(key("Galaxy S25 256GB Azul", "panafoto"));
  });
});

describe("Brand family inference (store omits manufacturer)", () => {
  test("iPhone implies Apple", () => {
    expect(inferBrandFromFamily("iPhone 17 512GB")).toBe("Apple");
  });

  test("MacBook implies Apple", () => {
    expect(inferBrandFromFamily("MacBook Air M3 13")).toBe("Apple");
  });

  test("Galaxy implies Samsung", () => {
    expect(inferBrandFromFamily("Galaxy S25 FE")).toBe("Samsung");
  });

  test("Bravia implies Sony", () => {
    expect(inferBrandFromFamily('BRAVIA 8 OLED 65"')).toBe("Sony");
  });

  test("PlayStation implies Sony", () => {
    expect(inferBrandFromFamily("PlayStation 5 Slim")).toBe("Sony");
  });

  test("IdeaPad implies Lenovo", () => {
    expect(inferBrandFromFamily("IdeaPad Slim 3 15AMN8")).toBe("Lenovo");
  });

  test("Pavilion implies HP", () => {
    expect(inferBrandFromFamily("Pavilion 15")).toBe("HP");
  });

  test("Vivobook implies Asus", () => {
    expect(inferBrandFromFamily("Vivobook Go 15")).toBe("Asus");
  });

  test("Inspiron implies Dell", () => {
    expect(inferBrandFromFamily("Inspiron 15")).toBe("Dell");
  });

  test("Nitro implies Acer", () => {
    expect(inferBrandFromFamily("Nitro V15")).toBe("Acer");
  });

  test("InstaView implies LG", () => {
    expect(inferBrandFromFamily("Refrigeradora InstaView 20pc")).toBe("LG");
  });

  test("Nintendo Switch implies Nintendo", () => {
    expect(inferBrandFromFamily("Nintendo Switch OLED")).toBe("Nintendo");
  });

  test("Xbox implies Microsoft", () => {
    expect(inferBrandFromFamily("Xbox Series X 1TB")).toBe("Microsoft");
  });

  test("PowerShot implies Canon", () => {
    expect(inferBrandFromFamily("PowerShot V10")).toBe("Canon");
  });

  test("EcoTank implies Epson", () => {
    expect(inferBrandFromFamily("EcoTank L3250")).toBe("Epson");
  });

  test("Air Fryer Ninja implies Ninja", () => {
    expect(inferBrandFromFamily("Air Fryer Ninja 4QT")).toBe("Ninja");
  });

  test("unknown family returns null", () => {
    expect(inferBrandFromFamily("Cargador USB-C 65W")).toBeNull();
  });

  test("brand inferred from family is used in the key", () => {
    expect(identity("iPhone 17 512GB", "panafoto").brand).toBe("Apple");
  });

  test("explicit vendor wins over ambiguous panel terms", () => {
    expect(identity("Televisor QLED 55 4K", "titan").brand).toBe("Samsung");
    expect(
      deriveIdentity({ title: "Televisor QLED 55 4K", vendor: "TCL", storeSlug: "titan" }).brand
    ).toBe("TCL");
  });
});

describe("Model-code matching (same product across stores)", () => {
  test("HP 15-FC0287LA matches across stores", () => {
    const a = key("HP 15-FC0287LA | Ryzen 7 | 8GB RAM | 512GB SSD | 15.6\"", "multimax");
    const b = key("Laptop HP 15-FC0287LA con Procesador R7-7730U 8GB 512GB", "titan");
    const c = key("Laptop HP 15-FC0287LA | AMD Ryzen 7 7730U | 8 GB RAM | 512 GB SSD", "panafoto");
    expect(a).toBe(b);
    expect(a).toBe(c);
  });

  test("same HP model with 16GB RAM is not the same config", () => {
    expect(key("HP 15-FC0287LA | 8GB RAM | 512GB SSD", "multimax")).not.toBe(
      key("HP 15-FC0287LA | 16GB RAM | 512GB SSD", "titan")
    );
  });

  test("LG WK25BS6 matches", () => {
    expect(key("LG WK25BS6", "panafoto")).toBe(key("Lavadora LG WK25BS6", "multimax"));
  });

  test("Samsung U8000F 55\" matches across stores", () => {
    expect(key('Televisor Samsung 55" U8000F 4K', "titan")).toBe(
      key('Televisor Crystal UHD Samsung 55" U8000F Smart TV', "panafoto")
    );
  });

  test("Samsung U8000F 55\" never matches U8000F 65\"", () => {
    expect(key('Televisor Samsung 55" U8000F', "titan")).not.toBe(
      key('Televisor Samsung 65" U8000F', "panafoto")
    );
  });

  test("Canon PIXMA TS3610 matches", () => {
    expect(key("Impresora Canon PIXMA TS3610", "titan")).toBe(
      key("Impresora inalámbrica multifunción Canon TS3610", "panafoto")
    );
  });

  test("Samsung DV22C6370PP matches (laundry, 22kg)", () => {
    expect(key("Secadora Samsung DV22C6370PP | Gas | 22kg", "multimax")).toBe(
      key("Secadora a Gas Samsung 22kg DV22C6370PP/AP", "rodelag")
    );
  });

  test("LG LRGN6325Z matches (stove)", () => {
    expect(key("Estufa a Gas LG LRGN6325Z 30\"", "multimax")).toBe(
      key("Estufa a gas 30\" LRGN6325Z LG", "rodelag")
    );
  });

  test("Ninja BN300 matches", () => {
    expect(key("Licuadora Personal Ninja 700W BN300", "titan")).toBe(
      key("Licuadora personal Ninja Nutri-Blender BN300", "panafoto")
    );
  });

  test("Logitech H390 matches", () => {
    expect(key("Audífonos Logitech H390 USB", "titan")).toBe(
      key("Logitech H390 Headset USB", "panafoto")
    );
  });

  test("model code is normalized into the key", () => {
    expect(key("Canon PIXMA TS3610", "titan")).toBe("canon::ts3610");
  });
});

describe("Strict negatives (different products never merge)", () => {
  test("Sony BRAVIA 8 65\" OLED never merges with BRAVIA 2 65\" LED", () => {
    const bravia8 = key(
      'Televisor Sony BRAVIA 8 OLED 4K HDR de 65" con Google TV',
      "panafoto"
    );
    const bravia2 = key('Televisor Sony Bravia 2 65" Pulgadas Smart 4K', "titan");
    expect(bravia8).not.toBe(bravia2);
  });

  test("BRAVIA 8 55\" never merges with BRAVIA 8 65\"", () => {
    expect(key('Sony BRAVIA 8 | 55" | OLED', "multimax")).not.toBe(
      key('Sony BRAVIA 8 | 65" | OLED', "multimax")
    );
  });

  test("Samsung 55\" layer TV never merges with 65\"", () => {
    expect(key('Televisor Samsung 55" Crystal UHD Smart TV', "titan")).not.toBe(
      key('Televisor Samsung 65" Crystal UHD Smart TV', "titan")
    );
  });

  test("QLED and Neo QLED variants of the same model stay separate", () => {
    expect(key('Televisor Samsung QN85F 65" QLED', "panafoto")).not.toBe(
      key('Televisor Samsung QN85F 65" Neo QLED', "panafoto")
    );
  });

  test("Galaxy S25 FE 512GB never merges with Galaxy S25 256GB", () => {
    expect(key("Galaxy S25 FE 512GB", "panafoto")).not.toBe(key("Galaxy S25 256GB", "titan"));
  });

  test("iPhone 17 256GB never merges with iPhone 17 Pro 256GB", () => {
    expect(key("iPhone 17 256GB", "panafoto")).not.toBe(key("iPhone 17 Pro 256GB", "multimax"));
  });

  test("iPhone 16 128GB never merges with iPhone 16 256GB", () => {
    expect(key("iPhone 16 128GB Rosa", "titan")).not.toBe(key("iPhone 16 256GB Rosa", "titan"));
  });

  test("TV 55\" never merges with TV 65\" (same model family, no code)", () => {
    expect(key('Televisor LG 55" LED Smart 4K', "titan")).not.toBe(
      key('Televisor LG 65" LED Smart 4K', "titan")
    );
  });

  test("brandless signatures are scoped to their store", () => {
    expect(key("Cable HDMI 2 Metros", "titan")).not.toBe(key("Cable HDMI 2 Metros", "multimax"));
  });

  test("different 2.4GHz devices never merge on the frequency token", () => {
    expect(
      key("Teclado Numérico Inalámbrico 2.4GHz KNP-110", "ptytec")
    ).not.toBe(key("Cámara WiFi 2.4GHz 1080p ARG-SV-8090WT", "yoytec"));
  });

  test("TP-Link AX1800 adapter and router are not the same product", () => {
    expect(
      key("Adaptador Inalámbrico TP-Link AX1800 Archer TX20U", "yoytec")
    ).not.toBe(key("Router TP-LINK AX1800 Doble Banda Wi-Fi 6", "titan"));
  });

  test("accessory never merges with the device", () => {
    expect(key("Funda Samsung Galaxy S25 256GB", "panafoto")).not.toBe(
      key("Samsung Galaxy S25 256GB", "panafoto")
    );
  });
});

describe("GTIN matching", () => {
  test("same GTIN matches even with very different titles", () => {
    const a = deriveIdentity({ title: "iPhone 17 512GB", storeSlug: "panafoto", gtin: "0194253012345" });
    const b = deriveIdentity({
      title: "Apple iPhone 17 512 GB Titanio",
      storeSlug: "multimax",
      gtin: "0194253012345",
    });
    expect(a.matchKey).toBe(b.matchKey);
  });

  test("GTIN key format is gtin::<digits>", () => {
    expect(
      deriveIdentity({ title: "iPhone 17 512GB", storeSlug: "panafoto", gtin: "0194253012345" })
        .matchKey
    ).toBe("gtin::0194253012345");
  });

  test("different GTINs never match", () => {
    expect(
      deriveIdentity({ title: "Producto", storeSlug: "x", gtin: "0194253012345" }).matchKey
    ).not.toBe(
      deriveIdentity({ title: "Producto", storeSlug: "x", gtin: "0194253012346" }).matchKey
    );
  });

  test("invalid GTIN falls back to the normal matcher", () => {
    const withInvalid = deriveIdentity({ title: "iPhone 17 512GB", storeSlug: "x", gtin: "123" });
    expect(withInvalid.matchKey).toBe("apple::iphone-17-512gb");
  });

  test("normalizeGtin accepts 8..14 digits and rejects other values", () => {
    expect(normalizeGtin("0194253012345")).toBe("0194253012345");
    expect(normalizeGtin("019-4253-012345")).toBe("0194253012345");
    expect(normalizeGtin("1234567")).toBeNull();
    expect(normalizeGtin("abc")).toBeNull();
    expect(normalizeGtin(null)).toBeNull();
  });

  test("GTIN strategy is reported", () => {
    expect(
      deriveIdentity({ title: "iPhone 17 512GB", storeSlug: "x", gtin: "0194253012345" }).strategy
    ).toBe("gtin");
  });
});

describe("Colors and commercial noise", () => {
  test("extractColor detects Titan colors", () => {
    expect(extractColor("iPhone 16 128GB Rosa")).toBe("rosa");
    expect(extractColor("iPhone 16 128GB Teal")).toBe("teal");
    expect(extractColor("Galaxy S25 256GB Titanio")).toBe("titanio");
  });

  test("color is stored in specs", () => {
    const id = identity("iPhone 16 128GB Rosa", "titan");
    expect(id.specs.color).toBe("rosa");
  });

  test("color does not change signature keys", () => {
    expect(key("Bocina JBL Go 4 Rosa", "multimax")).toBe(key("Bocina JBL Go 4 Azul", "multimax"));
  });

  test("commercial noise does not change Galaxy keys", () => {
    expect(key("Galaxy S25 256GB 5G Liberado Dual SIM", "titan")).toBe(
      key("Galaxy S25 256GB", "panafoto")
    );
  });

  test("e-sim / desbloqueado noise is ignored", () => {
    expect(key("iPhone 16 128GB E-SIM Desbloqueado", "titan")).toBe(
      key("iPhone 16 128GB", "panafoto")
    );
  });
});

describe("Model token sanity", () => {
  test("rejects IP ratings (IP67, IPX4)", () => {
    expect(looksLikeModelToken("IP67")).toBe(false);
    expect(looksLikeModelToken("IPX4")).toBe(false);
  });

  test("rejects resolutions and refresh rates", () => {
    expect(looksLikeModelToken("1080P")).toBe(false);
    expect(looksLikeModelToken("165HZ")).toBe(false);
  });

  test("rejects CPUs and voltage ranges", () => {
    expect(looksLikeModelToken("I5-1235U")).toBe(false);
    expect(looksLikeModelToken("100V-240V")).toBe(false);
  });

  test("rejects frequency bands (2.4GHZ, 5GHZ)", () => {
    expect(looksLikeModelToken("2.4GHZ")).toBe(false);
    expect(looksLikeModelToken("5GHZ")).toBe(false);
  });

  test("rejects Wi-Fi speed classes (AX1800, AC1200, N300)", () => {
    expect(looksLikeModelToken("AX1800")).toBe(false);
    expect(looksLikeModelToken("AC1200")).toBe(false);
    expect(looksLikeModelToken("N300")).toBe(false);
  });

  test("keeps short router model codes (AX23)", () => {
    expect(looksLikeModelToken("AX23")).toBe(true);
  });

  test("accepts real model codes", () => {
    expect(looksLikeModelToken("TS3610")).toBe(true);
    expect(looksLikeModelToken("15-FC0287LA")).toBe(true);
    expect(looksLikeModelToken("LRGN6325Z")).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Candidate discovery (pg_trgm + reglas estrictas)                           */
/* -------------------------------------------------------------------------- */

import {
  candidateCompatibility,
  candidateScreenSize,
  candidateSeriesTokens,
  type CandidateView,
} from "./candidates";

const view = (overrides: Partial<CandidateView> = {}): CandidateView => ({
  id: "product-a",
  matchKey: "samsung::galaxy-s25-256gb",
  canonicalName: "Samsung Galaxy S25 256GB",
  brand: "Samsung",
  modelNumber: "S25",
  category: "celulares",
  specs: { storage: "256gb", color: "negro" },
  bestPriceCents: 100_000,
  storeSlugs: ["multimax"],
  ...overrides,
});

describe("Candidate discovery: accepts high-precision pairs", () => {
  test("same brand/model/storage, disjoint stores and close price", () => {
    const decision = candidateCompatibility(view(), view({ id: "b", storeSlugs: ["titan"] }));
    expect(decision).toEqual({ ok: true, reason: "ok" });
  });

  test("accepts pairs at exactly the 1.65x price limit", () => {
    const decision = candidateCompatibility(
      view(),
      view({ id: "b", storeSlugs: ["titan"], bestPriceCents: 165_000 })
    );
    expect(decision.ok).toBe(true);
  });

  test("accepts when only one side declares the panel technology", () => {
    const decision = candidateCompatibility(
      view({
        category: "televisores",
        modelNumber: "U8000F",
        canonicalName: 'Televisor Samsung 55" U8000F',
        specs: { screenSizeInches: 55, panelTechnology: null },
        storeSlugs: ["titan"],
      }),
      view({
        id: "b",
        category: "televisores",
        modelNumber: "U8000F",
        canonicalName: 'Televisor Samsung 55" U8000F QLED',
        specs: { screenSizeInches: 55, panelTechnology: "qled" },
        storeSlugs: ["panafoto"],
      })
    );
    expect(decision.ok).toBe(true);
  });

  test("equal GTIN is enough even with different titles", () => {
    const decision = candidateCompatibility(
      view({
        canonicalName: "Producto Alfa",
        modelNumber: null,
        specs: { gtin: "0194253012345" },
      }),
      view({
        id: "b",
        canonicalName: "Producto Beta",
        modelNumber: null,
        storeSlugs: ["titan"],
        specs: { gtin: "0194253012345" },
      })
    );
    expect(decision.ok).toBe(true);
  });

  test("series fallback works when both model numbers are missing", () => {
    const decision = candidateCompatibility(
      view({ canonicalName: "Galaxy S25 256GB", modelNumber: null }),
      view({
        id: "b",
        canonicalName: "S25 256GB",
        modelNumber: null,
        storeSlugs: ["titan"],
      })
    );
    expect(decision.ok).toBe(true);
  });

  test("accepts laptop pairs with same model and storage", () => {
    const decision = candidateCompatibility(
      view({
        category: "computadoras",
        modelNumber: "15-FC0287LA",
        canonicalName: "Laptop HP 15-FC0287LA 8GB 512GB",
        specs: { storage: "512gb", ram: "8gb" },
      }),
      view({
        id: "b",
        category: "computadoras",
        modelNumber: "15-FC0287LA",
        canonicalName: "HP 15-FC0287LA 512GB",
        specs: { storage: "512gb" },
        storeSlugs: ["titan"],
      })
    );
    expect(decision.ok).toBe(true);
  });

  test("accepts same model with different colors", () => {
    const decision = candidateCompatibility(
      view({ specs: { storage: "256gb", color: "negro" } }),
      view({ id: "b", storeSlugs: ["titan"], specs: { storage: "256gb", color: "teal" } })
    );
    expect(decision.ok).toBe(true);
  });

  test("accepts when similarity is above the configured minimum", () => {
    const decision = candidateCompatibility(
      view(),
      view({ id: "b", storeSlugs: ["titan"] }),
      { similarity: 0.8, minSimilarity: 0.35 }
    );
    expect(decision.ok).toBe(true);
  });
});

describe("Candidate discovery: strict rejections", () => {
  test("never merges a product with itself", () => {
    expect(candidateCompatibility(view(), view()).reason).toBe("same-product");
  });

  test("rejects different categories", () => {
    expect(
      candidateCompatibility(view(), view({ id: "b", category: "televisores" })).reason
    ).toBe("category-mismatch");
  });

  test("rejects categories outside celulares/TV/laptops", () => {
    expect(
      candidateCompatibility(
        view({ category: "perifericos", specs: {} }),
        view({ id: "b", category: "perifericos", specs: {} })
      ).reason
    ).toBe("category-not-candidate");
  });

  test("rejects accessories (fundas, cables)", () => {
    expect(
      candidateCompatibility(view({ specs: { storage: "256gb", isAccessory: true } }), view({
        id: "b",
        storeSlugs: ["titan"],
      })).reason
    ).toBe("accessory");
  });

  test("rejects missing or different brands", () => {
    expect(
      candidateCompatibility(view({ brand: null }), view({ id: "b", storeSlugs: ["titan"] })).reason
    ).toBe("brand-mismatch");
    expect(
      candidateCompatibility(view(), view({ id: "b", brand: "Apple", storeSlugs: ["titan"] }))
        .reason
    ).toBe("brand-mismatch");
  });

  test("rejects pairs that already share a store", () => {
    expect(
      candidateCompatibility(view(), view({ id: "b", storeSlugs: ["multimax"] })).reason
    ).toBe("shared-store");
  });

  test("rejects different GTINs", () => {
    expect(
      candidateCompatibility(
        view({ specs: { storage: "256gb", gtin: "0194253012345" } }),
        view({
          id: "b",
          storeSlugs: ["titan"],
          specs: { storage: "256gb", gtin: "0194253012346" },
        })
      ).reason
    ).toBe("gtin-mismatch");
  });

  test("rejects different storage", () => {
    expect(
      candidateCompatibility(
        view({ specs: { storage: "256gb" } }),
        view({ id: "b", storeSlugs: ["titan"], specs: { storage: "512gb" } })
      ).reason
    ).toBe("storage-mismatch");
  });

  test("rejects different screen sizes (55 vs 65)", () => {
    expect(
      candidateCompatibility(
        view({
          category: "televisores",
          modelNumber: "U8000F",
          canonicalName: 'Televisor Samsung 55" U8000F',
          specs: { screenSizeInches: 55 },
          storeSlugs: ["titan"],
        }),
        view({
          id: "b",
          category: "televisores",
          modelNumber: "U8000F",
          canonicalName: 'Televisor Samsung 65" U8000F',
          specs: { screenSizeInches: 65 },
          storeSlugs: ["panafoto"],
        })
      ).reason
    ).toBe("size-mismatch");
  });

  test("rejects different panel technologies (QLED vs OLED)", () => {
    expect(
      candidateCompatibility(
        view({
          category: "televisores",
          modelNumber: "U8000F",
          canonicalName: 'Televisor Samsung 55" U8000F QLED',
          specs: { screenSizeInches: 55, panelTechnology: "qled" },
          storeSlugs: ["titan"],
        }),
        view({
          id: "b",
          category: "televisores",
          modelNumber: "U8000F",
          canonicalName: 'Televisor Samsung 55" U8000F OLED',
          specs: { screenSizeInches: 55, panelTechnology: "oled" },
          storeSlugs: ["panafoto"],
        })
      ).reason
    ).toBe("panel-mismatch");
  });

  test("rejects different model numbers", () => {
    expect(
      candidateCompatibility(
        view({
          category: "computadoras",
          modelNumber: "15-FC0287LA",
          canonicalName: "Laptop HP 15-FC0287LA",
          specs: { storage: "512gb" },
        }),
        view({
          id: "b",
          category: "computadoras",
          modelNumber: "15-FC0288LA",
          canonicalName: "Laptop HP 15-FC0288LA",
          specs: { storage: "512gb" },
          storeSlugs: ["titan"],
        })
      ).reason
    ).toBe("model-mismatch");
  });

  test("rejects no shared series when both models are missing", () => {
    expect(
      candidateCompatibility(
        view({ canonicalName: "Modelo X100", modelNumber: null, specs: {} }),
        view({
          id: "b",
          canonicalName: "Modelo Y200",
          modelNumber: null,
          specs: {},
          storeSlugs: ["titan"],
        })
      ).reason
    ).toBe("no-shared-series");
  });

  test("rejects iPhone tiers (17 vs 17 Pro)", () => {
    expect(
      candidateCompatibility(
        view({
          brand: "Apple",
          modelNumber: null,
          canonicalName: "iPhone 17 256GB",
          specs: { storage: "256gb" },
        }),
        view({
          id: "b",
          brand: "Apple",
          modelNumber: null,
          canonicalName: "iPhone 17 Pro 256GB",
          specs: { storage: "256gb" },
          storeSlugs: ["titan"],
        })
      ).reason
    ).toBe("iphone-variant-mismatch");
  });

  test("rejects Galaxy tiers (S25 FE vs S25)", () => {
    expect(
      candidateCompatibility(
        view({ modelNumber: null, canonicalName: "Galaxy S25 FE 256GB", specs: { storage: "256gb" } }),
        view({
          id: "b",
          modelNumber: null,
          canonicalName: "Galaxy S25 256GB",
          specs: { storage: "256gb" },
          storeSlugs: ["titan"],
        })
      ).reason
    ).toBe("galaxy-variant-mismatch");
  });

  test("rejects price ratios above 1.65x", () => {
    expect(
      candidateCompatibility(
        view(),
        view({ id: "b", storeSlugs: ["titan"], bestPriceCents: 170_000 })
      ).reason
    ).toBe("price-ratio-1.70");
  });

  test("rejects missing prices", () => {
    expect(
      candidateCompatibility(view({ bestPriceCents: null }), view({ id: "b", storeSlugs: ["titan"] }))
        .reason
    ).toBe("missing-price");
  });

  test("rejects low title similarity when provided", () => {
    expect(
      candidateCompatibility(view(), view({ id: "b", storeSlugs: ["titan"] }), {
        similarity: 0.2,
      }).reason
    ).toBe("low-title-similarity");
  });
});

describe("Candidate screen size extraction", () => {
  test("reads laptop inches from canonical names", () => {
    expect(candidateScreenSize('MacBook Neo 13" Pulgadas Apple 256GB')).toBe(13);
    expect(candidateScreenSize('Laptop HP 15.6" FHD')).toBe(15.6);
    expect(candidateScreenSize('Monitor Samsung 27 pulgadas')).toBe(27);
  });

  test("returns null when no size is present", () => {
    expect(candidateScreenSize("iPhone 17 256GB")).toBeNull();
  });

  test("rejects laptop candidates with different screen sizes", () => {
    const decision = candidateCompatibility(
      view({
        category: "computadoras",
        brand: "Apple",
        modelNumber: null,
        canonicalName: 'MacBook Neo 13" Pulgadas Apple 256GB Chip A18 Pro',
        specs: { storage: "256gb" },
      }),
      view({
        id: "b",
        category: "computadoras",
        brand: "Apple",
        modelNumber: null,
        canonicalName: 'MacBook Neo 15" Pulgadas Apple 256GB Chip A18 Pro',
        specs: { storage: "256gb" },
        storeSlugs: ["titan"],
      })
    );
    expect(decision.reason).toBe("size-mismatch");
  });
});

describe("Candidate series token extraction", () => {
  test("keeps real model tokens (S25, U8000F, 15-FC0287LA)", () => {
    expect(candidateSeriesTokens("Samsung Galaxy S25 256GB")).toContain("S25");
    expect(candidateSeriesTokens('Televisor Samsung 55" U8000F')).toContain("U8000F");
    expect(candidateSeriesTokens("Laptop HP 15-FC0287LA 512GB")).toContain("15-FC0287LA");
  });

  test("ignores specs, sizes and IP ratings", () => {
    const tokens = candidateSeriesTokens("Bocina JBL 4K 55 IP67 AX1800 2.4GHZ");
    expect(tokens).not.toContain("4K");
    expect(tokens).not.toContain("55");
    expect(tokens).not.toContain("IP67");
    expect(tokens).not.toContain("AX1800");
    expect(tokens).not.toContain("2.4GHZ");
  });
});

/* -------------------------------------------------------------------------- */
/* Aire acondicionado TCL BreezeIn 12,000 BTU (caso real 4 tiendas)           */
/* -------------------------------------------------------------------------- */

describe("A/C: TCL BreezeIn 12,000 BTU SEER 28 matches across stores", () => {
  test("the 4 real listings produce the same matchKey", () => {
    const panafoto = deriveIdentity({
      title:
        "Split Color Blanco Inverter 12K BTU/BTU R32A Coil de Cobre Incluye 3M Tubería y Cable WiFi Protector de Voltaje",
      vendor: "TCL",
      modelNumber: "TAC12CSDIBWH",
      storeSlug: "panafoto",
    });
    const photura = deriveIdentity({
      title: "TCL Aire Acondicionado Split Inverter 12,000 BTU SEER 28",
      vendor: "TCL",
      sku: "TAC12CSDIBWHI/TAC12CSDIBWHO",
      storeSlug: "photura",
    });
    const multimax = deriveIdentity({
      title: "Kit Promo TCL TAC-12CSDI/BWH 12,000 BTU SEER 28 WiFi R32 A/C",
      vendor: "TCL",
      modelNumber: "TAC-12CSDI-BWH",
      storeSlug: "multimax",
    });
    const rodelag = deriveIdentity({
      title: "Aire Acondicionado Split Inverter 12000BTU Modelo TAC12CSDIBWH TCL Serie BreezeIn SEER 27.5",
      storeSlug: "rodelag",
    });
    expect(panafoto.matchKey).toBe("tcl::tac12csdibwh-12000btu");
    expect(photura.matchKey).toBe("tcl::tac12csdibwh-12000btu");
    expect(multimax.matchKey).toBe("tcl::tac12csdibwh-12000btu");
    expect(rodelag.matchKey).toBe("tcl::tac12csdibwh-12000btu");
    expect(panafoto.specs.btu).toBe(12000);
    expect(rodelag.specs.seer).toBe(27.5);
    expect(rodelag.specs.seerTier).toBe(28);
  });

  test("TAC-12CSDI/BWH, TAC-12CSDI-BWH and TAC12CSDIBWH are the same key", () => {
    const slash = key("Aire Acondicionado TCL TAC-12CSDI/BWH 12,000 BTU", "multimax");
    const dash = key("Aire Acondicionado TCL TAC-12CSDI-BWH 12,000 BTU", "titan");
    const plain = key("Aire Acondicionado TCL TAC12CSDIBWH 12,000 BTU", "rodelag");
    expect(slash).toBe(dash);
    expect(dash).toBe(plain);
    expect(plain).toBe("tcl::tac12csdibwh-12000btu");
  });

  test("TAC-12CSDI-BWG (SEER 17) never collides with BWH", () => {
    const bwg = key("Aire Acondicionado TCL TAC-12CSDI-BWG 12,000 BTU SEER 17", "multimax");
    expect(bwg).toBe("tcl::tac12csdibwg-12000btu");
    expect(bwg).not.toBe("tcl::tac12csdibwh-12000btu");
  });

  test("R32/R410A gases, 12K and SEER28 are never model numbers", () => {
    expect(looksLikeModelToken("R32")).toBe(false);
    expect(looksLikeModelToken("R32A")).toBe(false);
    expect(looksLikeModelToken("R410A")).toBe(false);
    expect(looksLikeModelToken("12K")).toBe(false);
    expect(looksLikeModelToken("SEER28")).toBe(false);
  });

  test("extractBtu understands 12K and localized thousands", () => {
    expect(extractBtu("Split 12K BTU")).toBe(12000);
    expect(extractBtu("12.000 BTU")).toBe(12000);
    expect(extractBtu("12000BTU")).toBe(12000);
    expect(extractBtu("12k-btu")).toBe(12000);
    expect(extractBtu("18K BTUs")).toBe(18000);
  });

  test("extractSeer reads SEER in both orders", () => {
    expect(extractSeer("Aire Split Inverter SEER 28")).toBe(28);
    expect(extractSeer("SEER: 27.5 WiFi")).toBe(27.5);
    expect(extractSeer("Aire 28 SEER R32")).toBe(28);
    expect(extractSeer("Aire Split Inverter 12,000 BTU")).toBeNull();
  });

  test("BreezeIn infers TCL when the store omits the brand", () => {
    expect(inferBrandFromFamily("Aire Split Inverter Serie BreezeIn 12,000 BTU")).toBe("TCL");
  });
});

describe("Candidate discovery: aires-acondicionados", () => {
  const ac = (overrides: Partial<CandidateView> = {}): CandidateView =>
    view({
      matchKey: "tcl::tac12csdibwh-12000btu",
      canonicalName: "TCL Aire Acondicionado Split Inverter 12,000 BTU Serie BreezeIn",
      brand: "TCL",
      modelNumber: null,
      category: "aires-acondicionados",
      specs: { btu: 12000, seer: 28, seerTier: 28 },
      storeSlugs: ["multimax"],
      ...overrides,
    });

  test("accepts modelless A/C pairs with same brand, BTU and SEER family", () => {
    const decision = candidateCompatibility(
      ac(),
      ac({
        id: "b",
        canonicalName: "Aire Acondicionado TCL Split Inverter 12000 BTU SEER 28 BreezeIn",
        storeSlugs: ["rodelag"],
      })
    );
    expect(decision).toEqual({ ok: true, reason: "ok" });
  });

  test("rejects btu-mismatch (12,000 vs 18,000)", () => {
    const decision = candidateCompatibility(
      ac(),
      ac({ id: "b", specs: { btu: 18000, seer: 28, seerTier: 28 }, storeSlugs: ["rodelag"] })
    );
    expect(decision.reason).toBe("btu-mismatch");
  });

  test("rejects seer-mismatch (SEER 17 vs SEER 28)", () => {
    const decision = candidateCompatibility(
      ac(),
      ac({ id: "b", specs: { btu: 12000, seer: 17, seerTier: 17 }, storeSlugs: ["rodelag"] })
    );
    expect(decision.reason).toBe("seer-mismatch");
  });

  test("rejects modelless A/C pairs without a shared family word", () => {
    const decision = candidateCompatibility(
      ac(),
      ac({
        id: "b",
        canonicalName: "Aire Acondicionado TCL Ventana 12000 BTU SEER 28",
        storeSlugs: ["rodelag"],
      })
    );
    expect(decision.reason).toBe("no-shared-series");
  });

  test("different canonical models never merge via candidates", () => {
    const decision = candidateCompatibility(
      ac({ modelNumber: "TAC12CSDIBWH" }),
      ac({ id: "b", modelNumber: "TAC12CSDIBWG", storeSlugs: ["rodelag"] })
    );
    expect(decision.reason).toBe("model-mismatch");
  });
});

describe("DJI drones and systemic false-model noise guards", () => {
  test("controller codes (RCN3/RC2), platform tags (PS5/PS4), lengths/hours/bits/TX-RX are rejected", () => {
    for (const token of [
      "RCN3",
      "RC-N3",
      "RCN2",
      "RCN1",
      "RCN1C",
      "RC2",
      "RC-2",
      "PS5",
      "PS4",
      "24H",
      "48H",
      "250M",
      "1.8M",
      "10-BIT",
      "24-BIT",
      "4K120",
      "8K30",
      "1TX",
      "2TX",
      "4TX-8RX",
    ]) {
      expect(looksLikeModelToken(token)).toBe(false);
    }
  });

  test("DJI Lito X1 with RCN3 never collides with DJI Mini 5 Pro, Neo 2, or Lito 1", () => {
    const photuraLitoX1 = deriveIdentity({
      title:
        "DJI Lito X1 Drone | RCN3 | Quadcopter | 48MP | Video 4K | OcuSync 4.0 | ActiveTrack 360° | 36 Min",
      vendor: "DJI",
      storeSlug: "photura",
    });
    const evisionLitoX1 = deriveIdentity({
      title: "DRONE DJI LITO X1 CON CONTROL REMOTO RC N3",
      storeSlug: "evisionstore",
    });
    const evisionMini5 = deriveIdentity({
      title: "DRONE DJI MINI 5 PRO FLY MORE COMBO PLUS CON CONTROL REMOTO RC2 MT5MFNDRC331",
      storeSlug: "evisionstore",
    });
    const panafotoNeo2 = deriveIdentity({
      title: "Drone DJI Neo 2 Fly More Combo RCN3 | Detección de obstaculos omnidireccional",
      storeSlug: "panafoto",
    });
    const evisionLito1 = deriveIdentity({
      title: "DRONE DJI LITO 1 FLY MORE COMBO CON CONTROL REMOTO RCN3 DGN12CRCI5I",
      storeSlug: "evisionstore",
    });

    expect(photuraLitoX1.brand).toBe("DJI");
    expect(photuraLitoX1.modelNumber).toBeNull();
    expect(photuraLitoX1.matchKey).toBe("dji::drone-lito-x1-rcn3");
    expect(evisionLitoX1.matchKey).toBe("dji::drone-lito-x1-rcn3");
    expect(photuraLitoX1.matchKey).not.toBe(evisionMini5.matchKey);
    expect(photuraLitoX1.matchKey).not.toBe(panafotoNeo2.matchKey);
    expect(photuraLitoX1.matchKey).not.toBe(evisionLito1.matchKey);
    expect(panafotoNeo2.matchKey).not.toBe(evisionLito1.matchKey);
  });

  test("DJI Neo 2 Fly More Combo RCN3 matches across Panafoto and eVision", () => {
    const panafoto = deriveIdentity({
      title: "Drone DJI Neo 2 Fly More Combo RCN3 | Detección de obstaculos omnidireccional",
      storeSlug: "panafoto",
    });
    const evision = deriveIdentity({
      title: "Dji Drone neo 2 fly more combo con control remoto rc-n3 en225",
      storeSlug: "evisionstore",
    });
    expect(panafoto.matchKey).toBe("dji::drone-neo-2-fly-more-combo-rcn3");
    expect(evision.matchKey).toBe("dji::drone-neo-2-fly-more-combo-rcn3");
  });

  test("Samsung S26+ without Galaxy word never collides with plain Galaxy S26", () => {
    const s26 = key("Galaxy S26 5G 512GB", "samsungpa");
    const s26Plus = key("CELULAR SAMSUNG S26+ COBALT VIOLET 6.7\" 512GB/12GB RAM", "raenco");
    expect(s26).toBe("samsung::galaxy-s26-512gb");
    expect(s26Plus).toBe("samsung::galaxy-s26-plus-512gb");
    expect(s26Plus).not.toBe(s26);
  });

  test("JBL Xtreme 4 (24H) never collides with JBL Boombox 4 (24H)", () => {
    const xtreme = key("JBL Xtreme 4 Bocina Portátil Bluetooth Waterproof 24H", "photura");
    const boombox = key("BOCINA JBL BOOMBOX 4 - NEGRA/ IP68/24H BATERIA/ BLUETOOTH", "raenco");
    expect(xtreme).not.toBe(boombox);
  });

  test("PS5 game never collides with PS5 DualSense controller", () => {
    const controller = key("Control Sony PS5 DualSense - Gris Camuflaje", "titan");
    const game = key("Juego MLB The Show 26 para PS5 | Simulación de Béisbol", "panafoto");
    expect(controller).not.toBe(game);
  });
});
