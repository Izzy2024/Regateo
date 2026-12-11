import { describe, expect, test } from "bun:test";
import { PANAMA_STORES, type PanamaStoreConfig } from "@regateo/shared";
import { mapGraphqlItem } from "./adapters/panafoto";
import { extractShopifyModelHint, mapShopifyProduct, type ShopifyProduct } from "./adapters/shopify";

function store(slug: string): PanamaStoreConfig {
  const found = PANAMA_STORES.find((candidate) => candidate.slug === slug);
  if (!found) throw new Error(`Tienda no registrada en PANAMA_STORES: ${slug}`);
  return found;
}

const PANAFOTO = store("panafoto");
const PHOTURA = store("photura");
const MULTIMAX = store("multimax");
const RODELAG = store("rodelag");

/* -------------------------------------------------------------------------- */
/* Panafoto (Magento GraphQL) — SKU real 155986 con custom_attributesV2        */
/* -------------------------------------------------------------------------- */

const PANAFOTO_155986 = {
  name: "Aire Acondicionado Split de 12,000 BTU TCL | Inverter | Wi-Fi | R32a | SEER 28 | 10 Años de Garantía en el Compresor",
  sku: "155986",
  url_key:
    "split-color-blanco-inverter-12k-btubtu-r32a-coil-de-cobre-incluye-3m-tuberia-y-cable-wifi-protector-de-voltaje-155986-5012",
  stock_status: "IN_STOCK",
  image: { url: "https://www.panafoto.com/media/catalog/product/t/a/tac-csdibw-003_2.jpg" },
  price_range: {
    minimum_price: {
      final_price: { value: 339.95, currency: "USD" },
      regular_price: { value: 529 },
    },
  },
  custom_attributesV2: {
    items: [
      { code: "manufacturer", selected_options: [{ label: "TCL", value: "1699" }] },
      { code: "reference", value: "TAC12CSDIBWH" },
      { code: "linea_blanca_aire_btu", selected_options: [{ label: "12,000 BTU", value: "4200" }] },
      { code: "cat3", selected_options: [{ label: "AIRES ACONDICIONADOS SPLIT", value: "1915" }] },
    ],
  },
};

describe("Panafoto mapGraphqlItem — TCL BreezeIn 155986", () => {
  test("extrae marca, modelo y categoría de custom_attributesV2", () => {
    const item = mapGraphqlItem(PANAFOTO_155986, PANAFOTO);
    expect(item).not.toBeNull();
    if (!item) return;

    expect(item.storeSlug).toBe("panafoto");
    expect(item.externalId).toBe("155986");
    expect(item.brand).toBe("TCL");
    expect(item.modelNumber).toBe("TAC12CSDIBWH");
    expect(item.productType).toBe("AIRES ACONDICIONADOS SPLIT");
    expect(item.priceCents).toBe(33995);
    expect(item.originalPriceCents).toBe(52900);
    expect(item.currency).toBe("USD");
    expect(item.inStock).toBe(true);
    // El SKU numérico interno de Panafoto NO debe usarse como modelo.
    expect(item.trustSkuModel).toBe(false);
    expect(item.url).toBe(
      "https://www.panafoto.com/split-color-blanco-inverter-12k-btubtu-r32a-coil-de-cobre-incluye-3m-tuberia-y-cable-wifi-protector-de-voltaje-155986-5012.html"
    );

    const specs = item.rawSpecs as Record<string, unknown>;
    expect(specs.reference).toBe("TAC12CSDIBWH");
    expect(specs.manufacturer).toBe("TCL");
    expect(specs.category).toBe("AIRES ACONDICIONADOS SPLIT");
    expect(specs.urlKey).toBe(PANAFOTO_155986.url_key);
    // El atributo BTU queda registrado para trazabilidad.
    expect(specs.linea_blanca_aire_btu).toBe("12,000 BTU");
  });

  test("degrada bien si custom_attributesV2 está ausente o null por error parcial", () => {
    const sinAtributos = { ...PANAFOTO_155986, custom_attributesV2: undefined };
    const item = mapGraphqlItem(sinAtributos, PANAFOTO);
    expect(item).not.toBeNull();
    if (!item) return;
    expect(item.brand).toBeNull();
    expect(item.modelNumber).toBeNull();
    expect(item.productType).toBeNull();
    expect(item.priceCents).toBe(33995);

    const conNull = { ...PANAFOTO_155986, custom_attributesV2: null };
    const itemNull = mapGraphqlItem(conNull, PANAFOTO);
    expect(itemNull).not.toBeNull();
    expect(itemNull?.priceCents).toBe(33995);
    expect(itemNull?.inStock).toBe(true);
  });
});

/* -------------------------------------------------------------------------- */
/* Shopify — extractShopifyModelHint (helper directo)                          */
/* -------------------------------------------------------------------------- */

describe("extractShopifyModelHint", () => {
  test("Caso A — SKU indoor/outdoor Photura → raíz TAC12CSDIBWH", () => {
    expect(
      extractShopifyModelHint(
        "TCL Aire Acondicionado Split Inverter 12,000 BTU | SEER 28 | BreezeIN",
        "tcl-aire-acondicionado-split-inverter-12-000-btu-seer-28",
        "TAC12CSDIBWHI/TAC12CSDIBWHO"
      )
    ).toBe("TAC12CSDIBWH");
  });

  test("Caso B1 — handle extiende el prefijo del título (Multimax BWH)", () => {
    expect(
      extractShopifyModelHint(
        "Aire Acondicionado TCL BreezeIN TAC-12CSDI | Inverter | 12,000 BTU | Wi-Fi | SEER 28",
        "kit-promo-tcl-tac-12csdi-bwh-12-000-btu-seer-28-wifi-r32-a-c",
        "PSN0116971"
      )
    ).toBe("TAC-12CSDI-BWH");
  });

  test("Caso B1 — variante BWG (SEER 17) es distinta a BWH", () => {
    expect(
      extractShopifyModelHint(
        "Aire Acondicionado TCL BreezeIN TAC-12CSDI | Inverter | 12,000 BTU | Wi-Fi | SEER 17",
        "kit-promo-tcl-tac-12csdi-bwg-12-000-btu-seer-17-wifi-r32-a-c",
        "PSN0116971"
      )
    ).toBe("TAC-12CSDI-BWG");
  });

  test("Caso B2 — segmento modelo-<codigo> en handle (Rodelag)", () => {
    expect(
      extractShopifyModelHint(
        "Aire Acondicionado Split Inverter 12000BTU Modelo TAC12CSDIBWH TCL Serie BreezeIn",
        "aire-acondicionado-split-inverter-12000btu-modelo-tac12csdibwh-tcl-serie-breezein",
        null
      )
    ).toBe("TAC12CSDIBWH");
  });

  test("negativo — handle sin código de modelo no inventa modelNumber", () => {
    expect(
      extractShopifyModelHint('TCL TV 55" 4K UHD Smart TV', "tcl-tv-55-4k-uhd-wifi", null)
    ).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/* Shopify — mapShopifyProduct (producto completo)                             */
/* -------------------------------------------------------------------------- */

function shopifyProduct(overrides: Partial<ShopifyProduct>): ShopifyProduct {
  return {
    id: 1,
    title: "Producto",
    handle: "producto",
    vendor: "TCL",
    product_type: "Aires Acondicionados",
    tags: [],
    variants: [
      {
        id: 100,
        title: "Default Title",
        price: "339.95",
        compare_at_price: "379.95",
        available: true,
        sku: null,
        barcode: null,
        option1: "Default Title",
      },
    ],
    images: [{ src: "https://cdn.shopify.com/s/files/1/x.webp" }],
    body_html: "<p>Descripción</p>",
    ...overrides,
  } as ShopifyProduct;
}

describe("mapShopifyProduct — TCL BreezeIn en 3 tiendas Shopify", () => {
  test("Photura: SKU indoor/outdoor → modelNumber TAC12CSDIBWH", () => {
    const product = shopifyProduct({
      id: 9262634369187,
      title:
        "TCL Aire Acondicionado Split Inverter 12,000 BTU | SEER 28 | BreezeIN | Alta Eficiencia | Tecnología T-AI | WiFi | Silencioso | 220v",
      handle: "tcl-aire-acondicionado-split-inverter-12-000-btu-seer-28",
      vendor: "TCL",
      product_type: "Aires Acondicionados Split",
      variants: [
        {
          id: 48153800671395,
          title: "Default Title",
          price: "339.95",
          compare_at_price: "379.95",
          available: true,
          sku: "TAC12CSDIBWHI/TAC12CSDIBWHO",
          barcode: null,
          option1: "Default Title",
        },
      ],
    });

    const item = mapShopifyProduct(product, PHOTURA);
    expect(item).not.toBeNull();
    if (!item) return;
    expect(item.storeSlug).toBe("photura");
    expect(item.brand).toBe("TCL");
    expect(item.modelNumber).toBe("TAC12CSDIBWH");
    expect(item.priceCents).toBe(33995);
    expect(item.originalPriceCents).toBe(37995);
    expect(item.inStock).toBe(true);
  });

  test("Multimax SEER 28: handle extiende título → modelNumber TAC-12CSDI-BWH", () => {
    const product = shopifyProduct({
      id: 7938730590285,
      title:
        "Aire Acondicionado TCL BreezeIN TAC-12CSDI | Inverter | 12,000 BTU | Wi-Fi | SEER 28",
      handle: "kit-promo-tcl-tac-12csdi-bwh-12-000-btu-seer-28-wifi-r32-a-c",
      vendor: "TCL",
      product_type: "Aires Acondicionados",
      variants: [
        {
          id: 43499553292365,
          title: "Default Title",
          price: "339.97",
          compare_at_price: "529.97",
          available: true,
          sku: "PSN0116971",
          barcode: "PSN0116702",
          option1: "Default Title",
        },
      ],
    });

    const item = mapShopifyProduct(product, MULTIMAX);
    expect(item).not.toBeNull();
    if (!item) return;
    expect(item.modelNumber).toBe("TAC-12CSDI-BWH");
    expect(item.priceCents).toBe(33997);
    expect(item.originalPriceCents).toBe(52997);
  });

  test("Multimax SEER 17: variante BWG ≠ BWH", () => {
    const product = shopifyProduct({
      id: 7938730590286,
      title:
        "Aire Acondicionado TCL BreezeIN TAC-12CSDI | Inverter | 12,000 BTU | Wi-Fi | SEER 17",
      handle: "kit-promo-tcl-tac-12csdi-bwg-12-000-btu-seer-17-wifi-r32-a-c",
      variants: [
        {
          id: 43499553292366,
          title: "Default Title",
          price: "329.97",
          compare_at_price: "499.97",
          available: true,
          sku: "PSN0116972",
          barcode: "PSN0116703",
          option1: "Default Title",
        },
      ],
    });

    const item = mapShopifyProduct(product, MULTIMAX);
    expect(item).not.toBeNull();
    if (!item) return;
    expect(item.modelNumber).toBe("TAC-12CSDI-BWG");
    expect(item.modelNumber).not.toBe("TAC-12CSDI-BWH");
  });

  test("Rodelag: segmento modelo-<codigo> → modelNumber TAC12CSDIBWH", () => {
    const product = shopifyProduct({
      id: 7000000000001,
      title:
        "Aire Acondicionado Split Inverter 12000BTU Modelo TAC12CSDIBWH TCL Serie BreezeIn",
      handle:
        "aire-acondicionado-split-inverter-12000btu-modelo-tac12csdibwh-tcl-serie-breezein",
      vendor: "TCL",
      product_type: "Aires Acondicionados",
      variants: [
        {
          id: 50000000000001,
          title: "Default Title",
          price: "339.95",
          compare_at_price: "379.95",
          available: true,
          sku: null,
          barcode: null,
          option1: "Default Title",
        },
      ],
    });

    const item = mapShopifyProduct(product, RODELAG);
    expect(item).not.toBeNull();
    if (!item) return;
    expect(item.modelNumber).toBe("TAC12CSDIBWH");
  });

  test("negativo: TV sin código de modelo no inventa modelNumber", () => {
    const product = shopifyProduct({
      id: 6000000000001,
      title: 'TCL TV 55" 4K UHD Smart TV',
      handle: "tcl-tv-55-4k-uhd-wifi",
      vendor: "TCL",
      product_type: "Televisores",
      variants: [
        {
          id: 60000000000001,
          title: "Default Title",
          price: "399.95",
          compare_at_price: "499.95",
          available: true,
          sku: null,
          barcode: null,
          option1: "Default Title",
        },
      ],
    });

    const item = mapShopifyProduct(product, MULTIMAX);
    expect(item).not.toBeNull();
    if (!item) return;
    expect(item.modelNumber == null).toBe(true);
  });

  test("descripción se recorta a 1200 caracteres en rawSpecs", () => {
    const longBody = "<p>" + "A".repeat(2000) + "</p>";
    const product = shopifyProduct({
      title:
        "TCL Aire Acondicionado Split Inverter 12,000 BTU | SEER 28 | BreezeIN",
      handle: "tcl-aire-acondicionado-split-inverter-12-000-btu-seer-28",
      body_html: longBody,
    });
    const item = mapShopifyProduct(product, PHOTURA);
    expect(item).not.toBeNull();
    if (!item) return;
    const description = (item.rawSpecs as { description: string }).description;
    expect(description.length).toBe(1200);
  });
});
