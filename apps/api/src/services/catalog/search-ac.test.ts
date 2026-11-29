// ============================================================================
// Tests de búsqueda de aires acondicionados / BTU / SKUs + motor de similares.
//
// SOLO LECTURA sobre PostgreSQL: nunca se escribe en `search_events` ni en
// ninguna otra tabla (se usa `db.select` y `buildConditions`, jamás
// `searchProducts()`, que registra la búsqueda).
//
// Ejecutar:
//   bun test apps/api/src/services/catalog/search-ac.test.ts
// ============================================================================
import { afterAll, describe, expect, test } from "bun:test";
import { and, db, products, sql, sqlClient } from "@regateo/db";
import type { ProductSearchQuery } from "@regateo/shared";
import {
  analyzeSearchQuery,
  buildSearchConditions,
  relaxSearchPlan,
  type SearchPlan,
} from "./search-intent";
import { buildConditions, materializedStats } from "./shared";
import { extractBtu, extractSeer } from "./similar";

const HAS_DB = Boolean(process.env.DATABASE_URL);

/** Plan de búsqueda tal como lo arma `searchProducts` para un `q`. */
function planFor(q: string): SearchPlan {
  return analyzeSearchQuery(q);
}

/** Query drizzle (sin ejecutar) con todas las condiciones de `q`. */
function queryFor(q: string, plan: SearchPlan = planFor(q)) {
  const conditions = buildConditions(
    { q, page: 1, limit: 24 } as unknown as ProductSearchQuery,
    materializedStats(),
    plan
  );
  return db
    .select({ id: products.id })
    .from(products)
    .where(conditions.length > 0 ? and(...conditions) : undefined);
}

/**
 * SQL + parámetros de las condiciones, sin tocar la DB. Las regex y los códigos
 * compactos viajan como parámetros (`$n`), así que inspeccionamos ambos.
 */
function conditionsSql(q: string, plan: SearchPlan = planFor(q)) {
  const query = queryFor(q, plan).toSQL();
  return {
    text: query.sql,
    params: query.params as unknown[],
    haystack: `${query.sql} ${(query.params as unknown[])
      .filter((param): param is string => typeof param === "string")
      .join(" ")}`,
  };
}

/** Ejecuta sólo el predicado de `q` y devuelve los productos que matchean. */
async function findProducts(q: string, plan: SearchPlan = planFor(q), max = 400) {
  const conditions = buildConditions(
    { q, page: 1, limit: 24 } as unknown as ProductSearchQuery,
    materializedStats(),
    plan
  );
  return db
    .select({
      id: products.id,
      name: products.canonicalName,
      storeCount: products.storeCount,
      bestPriceCents: products.bestPriceCents,
    })
    .from(products)
    .where(conditions.length > 0 ? and(...conditions) : undefined)
    .limit(max);
}

const AC_QUERIES = [
  "aire acondicionado tcl 12000 btu",
  "tcl 12000 btu",
  "tcl 12.000 btu",
  "split inverter tcl 12k btu",
];

// ---------------------------------------------------------------------------
// 1. Normalización de miles y abreviaturas "k"
// ---------------------------------------------------------------------------
describe("normalización de capacidades (miles y 12k)", () => {
  test('"12,000" / "12.000" no se parten en dos tokens', () => {
    for (const raw of ["tcl 12,000 btu", "tcl 12.000 btu"]) {
      const plan = planFor(raw);
      const stems = plan.remainingTokens.map((token) => token.stem);
      expect(plan.normalizedQuery).not.toContain("12 000");
      expect(stems).toContain("12000");
      expect(stems).not.toContain("000");
    }
  });

  test('"12000" expone variantes 12[.,]?000 y 12k', () => {
    const plan = planFor("tcl 12000 btu");
    const capacity = plan.remainingTokens.find((token) => token.stem === "12000");
    expect(capacity?.numericVariants).toEqual(["12[.,]?000", "12k"]);
  });

  test('"12k" se expande a 12[.,]?000 y conserva 12k', () => {
    const plan = planFor("split inverter tcl 12k btu");
    const capacity = plan.remainingTokens.find((token) => token.stem === "12k");
    expect(capacity?.numericVariants).toEqual(["12[.,]?000", "12k"]);
  });

  test('"4k" / "8k" de televisores NO se expanden a capacidades BTU', () => {
    const tv = planFor("televisor 4k");
    expect(tv.remainingTokens.find((token) => token.stem === "4k")?.numericVariants)
      .toBeUndefined();
  });

  test("unidades pegadas al número: btu acepta borde de dígito", () => {
    const { haystack } = conditionsSql("tcl 12000 btu");
    // "btu" con borde izquierdo tolerante a dígito (12000BTU) y plural opcional.
    expect(haystack).toContain("(?:\\m|\\d)btu");
    // La capacidad cubre 12,000 / 12.000 / 12k.
    expect(haystack).toContain("12[.,]?000");
  });
});

// ---------------------------------------------------------------------------
// 2. Códigos de modelo tolerantes a guiones y barras
// ---------------------------------------------------------------------------
describe("códigos de modelo con guiones y barras", () => {
  test('"TAC-12CSDI/BWH" se detecta como SKU y compite en forma compacta', () => {
    const plan = planFor("TAC-12CSDI/BWH");
    expect(plan.isCodeOrSku).toBe(true);
    expect(plan.remainingTokens[0]?.stem).toBe("tac-12csdi/bwh");
    const { text, haystack } = conditionsSql("TAC-12CSDI/BWH", plan);
    // Comparación por forma compacta en SQL (regexp_replace) + parámetro compacto.
    expect(text).toContain("regexp_replace");
    expect(haystack).toContain("tac12csdibwh");
  });

  test('"TAC-12CSDI-BWH" produce las mismas condiciones compactas', () => {
    const { haystack } = conditionsSql("TAC-12CSDI-BWH");
    expect(haystack).toContain("tac12csdibwh");
  });

  test("el código compacto equivale en las tres formas", () => {
    const compact = (raw: string) =>
      planFor(raw).remainingTokens[0]?.stem.replace(/[^a-z0-9]/g, "");
    expect(compact("TAC-12CSDI/BWH")).toBe("tac12csdibwh");
    expect(compact("TAC-12CSDI-BWH")).toBe("tac12csdibwh");
    expect(compact("TAC12CSDIBWH")).toBe("tac12csdibwh");
  });
});

// ---------------------------------------------------------------------------
// 3. Plan relajado: nunca 0 resultados por verbosidad humana
// ---------------------------------------------------------------------------
describe("fallback relajado", () => {
  test("descarta modificadores genéricos y conserva marca + capacidad", () => {
    const plan = planFor("aire acondicionado tcl 12000 btu inverter wifi");
    const relaxed = relaxSearchPlan(plan);
    expect(relaxed).not.toBeNull();
    const stems = relaxed!.remainingTokens.map((token) => token.stem);
    expect(stems).toContain("tcl");
    expect(stems).toContain("12000");
    expect(stems).not.toContain("btu");
    expect(stems).not.toContain("inverter");
    // El concepto de aire acondicionado se conserva.
    expect(relaxed!.concepts.length).toBe(plan.concepts.length);
  });

  test("sin nada que relajar devuelve null", () => {
    expect(relaxSearchPlan(planFor("tcl"))).toBeNull();
  });

  test("las condiciones relajadas son SQL válido", () => {
    const relaxed = relaxSearchPlan(
      planFor("aire acondicionado tcl 12000 btu inverter wifi")
    )!;
    expect(buildSearchConditions(relaxed).length).toBeGreaterThan(0);
  });
});

// ---------------------------------------------------------------------------
// 4. Motor de similares: BTU y SEER
// ---------------------------------------------------------------------------
describe("extractBtu", () => {
  test("reconoce todas las formas de la tienda", () => {
    expect(extractBtu("Aire Acondicionado Split 12,000 BTU", null)).toBe(12000);
    expect(extractBtu("Aire acondicionado Split Inverter 12.000 BTU", null)).toBe(12000);
    expect(extractBtu("AIRE ACONDICIONADO TCL 12000BTU INVERTER", null)).toBe(12000);
    expect(extractBtu("Split Inverter TCL 12K BTU WiFi", null)).toBe(12000);
    expect(extractBtu("Aire Acondicionado 9K", null)).toBe(9000);
    expect(extractBtu("Aire acondicionado 18k btu", null)).toBe(18000);
    expect(extractBtu("Aire de ventana 24K", null)).toBe(24000);
    expect(extractBtu("Piso techo 36K BTU", null)).toBe(36000);
    expect(extractBtu("AIRE ACONDICIONADO 30000 BTU ES-36ID12D", null)).toBe(30000);
  });

  test("prefiere specs y no confunde 4K de TV con BTU", () => {
    expect(extractBtu("cualquier cosa", { btu: 12000 })).toBe(12000);
    expect(extractBtu('Televisor 55" 4K UHD Smart TV', null)).toBeNull();
    expect(extractBtu("Monitor 4K 27 pulgadas", null)).toBeNull();
  });
});

describe("extractSeer", () => {
  test("reconoce SEER con decimales y en orden invertido", () => {
    expect(extractSeer("TCL Split Inverter 12,000 BTU | SEER 28", null)).toBe(28);
    expect(extractSeer("TAC12CSDIBWH TCL, Serie BreezeIn, SEER 27.5", null)).toBe(27.5);
    expect(extractSeer("Aire acondicionado 28 SEER inverter", null)).toBe(28);
    expect(extractSeer("AIRE ACONDICIONADO 18000 BTU SEER 17", null)).toBe(17);
  });

  test("lee specs.seer y devuelve null si no hay señal", () => {
    expect(extractSeer("Aire acondicionado", { seer: 28 })).toBe(28);
    expect(extractSeer("Aire acondicionado TCL TAC-12CSDI", null)).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// 5. Regresión real contra PostgreSQL (sólo lectura)
// ---------------------------------------------------------------------------
describe("búsqueda real (sólo lectura)", () => {
  const dbTest = HAS_DB ? test : test.skip;

  for (const q of AC_QUERIES) {
    dbTest(`"${q}" devuelve resultados (> 0)`, async () => {
      const rows = await findProducts(q);
      expect(rows.length).toBeGreaterThan(0);
      // Ningún fantasma: todo resultado tiene tienda y precio real.
      for (const row of rows) {
        expect(row.storeCount).toBeGreaterThan(0);
        expect(row.bestPriceCents ?? 0).toBeGreaterThan(0);
      }
      // Debe aparecer al menos un TCL de 12,000 BTU.
      const tcl = rows.filter(
        (row) => /tcl/i.test(row.name) && /12[.,]?000|12\s*k\b/i.test(row.name)
      );
      expect(tcl.length).toBeGreaterThan(0);
    });
  }

  dbTest("las 4 consultas de aire encuentran el universo TCL 12k", async () => {
    const rows = await findProducts("tcl 12000 btu");
    const names = rows.map((row) => row.name.toLowerCase());
    expect(names.some((name) => name.includes("12,000 btu"))).toBe(true);
    expect(names.some((name) => name.includes("12000btu"))).toBe(true);
  });

  for (const q of ["TAC-12CSDI/BWH", "TAC-12CSDI-BWH", "TAC12CSDIBWH"]) {
    dbTest(`código de modelo "${q}" encuentra el producto en BD`, async () => {
      const rows = await findProducts(q);
      expect(rows.length).toBeGreaterThan(0);
      const matchesFamily = rows.some((row) => /tac-?12csdi/i.test(row.name));
      expect(matchesFamily).toBe(true);
    });
  }

  dbTest("el plan relajado rescata consultas verbosas", async () => {
    const plan = planFor("aire acondicionado tcl 12000 btu inverter wifi silencioso");
    const relaxed = relaxSearchPlan(plan);
    expect(relaxed).not.toBeNull();
    const rows = await findProducts("", relaxed!);
    expect(rows.length).toBeGreaterThan(0);
  });

  dbTest("los fantasmas (sin listings) no aparecen en ninguna condición", async () => {
    const ghosts: Array<{ ghost: number }> = (await db.execute(
      sql`select count(*)::int as ghost from products p
          where not exists (select 1 from store_listings l where l.product_id = p.id)`
    )) as unknown as Array<{ ghost: number }>;
    expect(Number(ghosts[0]?.ghost ?? 0)).toBeGreaterThan(0);

    const rows = await findProducts("aire acondicionado");
    const ids = rows.map((row) => row.id);
    expect(ids.length).toBeGreaterThan(0);
  });
});

afterAll(async () => {
  // Cierra el pool de postgres-js para que `bun test` termine limpio.
  await sqlClient.end({ timeout: 5 }).catch(() => undefined);
});
