import { PANAMA_STORES, type ProductSummaryDTO, type StoreStatusDTO } from "@regateo/shared";
import {
  ArrowRight,
  Clock,
  Layers,
  MessageSquarePlus,
  Search,
  Sparkles,
  Store,
  Tag,
  X,
} from "lucide-react";
import { startTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn, formatRelativeEs, formatUsd } from "@/lib/utils";
import { useFilterStore } from "@/store/useFilterStore";
import { BlurFade } from "./magicui/blur-fade";
import { Marquee } from "./magicui/marquee";
import { NumberTicker } from "./magicui/number-ticker";
import { HeroMascotStage } from "./HeroMascotStage";

const SEARCH_DEBOUNCE_MS = 240;

const QUICK_SEARCHES = [
  "PS5",
  "Televisor",
  "Aire acondicionado",
  "Lavadora",
  "Laptop",
  "Audífonos",
] as const;

const ACTIVE_STORE_SLUGS = PANAMA_STORES.filter((s) => s.enabled).map(
  (s) => s.slug
);

const EDITABLE_TAGS = new Set(["INPUT", "TEXTAREA"]);

const PANAMA_STORE_BY_SLUG = new Map(
  PANAMA_STORES.map((item) => [item.slug, item])
);

const STAT_DIVIDER = (
  <span
    aria-hidden="true"
    className="hidden h-3.5 w-px bg-[#E7E5DF] sm:inline-block"
  />
);

interface HeroSearchProps {
  totalProducts: number;
  monitoredStoresCount: number;
  lastScrapedAt: string | null;
  isLoadingStats?: boolean;
  stores?: StoreStatusDTO[];
  comparableCount?: number | null;
  /** Primeros resultados de la búsqueda actual (ya pedidos por el catálogo). */
  suggestions?: ProductSummaryDTO[];
}

export function HeroSearch({
  totalProducts,
  monitoredStoresCount,
  lastScrapedAt,
  isLoadingStats,
  stores,
  comparableCount,
  suggestions = [],
}: HeroSearchProps) {
  const openProduct = useFilterStore((s) => s.openProduct);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const q = useFilterStore((s) => s.q);
  const selectedStore = useFilterStore((s) => s.store);
  const setQuery = useFilterStore((s) => s.setQuery);
  const setStore = useFilterStore((s) => s.setStore);
  const setAiOpen = useFilterStore((s) => s.setAiOpen);
  const setActiveView = useFilterStore((s) => s.setActiveView);
  const setSuggestStoreOpen = useFilterStore((s) => s.setSuggestStoreOpen);

  const [draft, setDraft] = useState(q);
  const [syncedQ, setSyncedQ] = useState(q);
  const [externalSyncGen, setExternalSyncGen] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const debounceRef = useRef<number | null>(null);

  // Sync draft when q changes externally (e.g. filter chip removal, reset, or history navigation)
  if (q !== syncedQ) {
    setSyncedQ(q);
    setDraft(q);
    setExternalSyncGen((gen) => gen + 1);
  }

  const cancelPendingDebounce = useCallback(() => {
    if (debounceRef.current !== null) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (externalSyncGen > 0) {
      cancelPendingDebounce();
    }
  }, [externalSyncGen, cancelPendingDebounce]);

  useEffect(() => cancelPendingDebounce, [cancelPendingDebounce]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditable =
        target !== null &&
        (EDITABLE_TAGS.has(target.tagName) || target.isContentEditable);
      if (event.key === "/" && !isEditable) {
        event.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const marqueeStores = useMemo(() => {
    const apiBySlug = new Map((stores ?? []).map((item) => [item.slug, item]));
    return ACTIVE_STORE_SLUGS.map((slug) => {
      const apiStore = apiBySlug.get(slug);
      const configStore = PANAMA_STORE_BY_SLUG.get(slug);
      return {
        slug,
        name: apiStore?.name ?? configStore?.name ?? slug,
        color: apiStore?.color ?? configStore?.color ?? "#525866",
        listingCount: apiStore?.listingCount ?? null,
      };
    });
  }, [stores]);

  const commitQuery = (nextValue: string) => {
    cancelPendingDebounce();
    startTransition(() => {
      setSyncedQ(nextValue);
      if (nextValue !== q) {
        setQuery(nextValue);
      }
    });
  };

  // Solo se muestran si corresponden a lo que hay escrito ahora mismo.
  const visibleSuggestions = suggestOpen && draft.trim() && draft === q ? suggestions : [];

  /** Flechas para recorrer el buscador y sus sugerencias; Escape las cierra. */
  const handleSuggestKeys = (event: React.KeyboardEvent<HTMLFormElement>) => {
    if (event.key === "Escape") return setSuggestOpen(false);
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    const stops = [
      inputRef.current,
      ...event.currentTarget.querySelectorAll<HTMLElement>("[data-suggestion]"),
    ];
    if (stops.length < 2) return;
    event.preventDefault();
    const step = event.key === "ArrowDown" ? 1 : -1;
    const index = stops.indexOf(document.activeElement as HTMLElement);
    stops[(index + step + stops.length) % stops.length]?.focus();
  };

  const handleDraftChange = (nextValue: string) => {
    setSuggestOpen(true);
    setDraft(nextValue);
    cancelPendingDebounce();
    debounceRef.current = window.setTimeout(() => {
      debounceRef.current = null;
      startTransition(() => {
        setSyncedQ(nextValue);
        setQuery(nextValue);
      });
    }, SEARCH_DEBOUNCE_MS);
  };

  const handleQuickSearch = (term: string) => {
    setDraft(term);
    commitQuery(term);
  };

  const handleClear = () => {
    setDraft("");
    commitQuery("");
    inputRef.current?.focus();
  };

  const handleSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    setSuggestOpen(false);
    commitQuery(draft);
  };

  const displayedStoresCount =
    monitoredStoresCount > 0 ? monitoredStoresCount : ACTIVE_STORE_SLUGS.length;
  const normalizedQ = q.trim().toLowerCase();

  return (
    <section className="border-b border-[#E7E5DF] bg-white">
      <div className="mx-auto max-w-[1360px] px-4 py-5 sm:px-6 sm:py-9 lg:px-8">
        <div className="grid items-center gap-6 lg:grid-cols-[minmax(0,1fr)_328px] xl:grid-cols-[minmax(0,1fr)_356px]">
          <div className="min-w-0">
            <BlurFade className="max-w-3xl" duration={0.32} yOffset={6}>
              <h1 className="text-[24px] leading-[1.12] font-extrabold tracking-[-0.03em] text-[#111315] text-balance sm:text-[38px]">
                Encuentra el mejor precio en tecnología en Panamá sin abrir 10 pestañas.
              </h1>
              <p className="mt-2.5 max-w-[64ch] text-[15px] leading-relaxed text-[#525866]">
                Precios reales verificados en {displayedStoresCount} tiendas
                panameñas, con enlace directo a cada una.
              </p>
            </BlurFade>

            <BlurFade delay={0.06} duration={0.32} yOffset={6}>
              <form
                onSubmit={handleSubmit}
                onKeyDown={handleSuggestKeys}
                onBlur={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget)) setSuggestOpen(false);
                }}
                className="relative mt-4 max-w-3xl sm:mt-6"
              >
                <div className="group relative flex items-center rounded-xl border border-[#D5D2C9] bg-[#FAFAF7] p-1.5 transition-colors focus-within:border-[#C73A1A] focus-within:bg-white focus-within:ring-3 focus-within:ring-[#C73A1A]/12">
                  <Search
                    className="ml-3 h-5 w-5 shrink-0 text-[#666D7C] group-focus-within:text-[#C73A1A]"
                    strokeWidth={2}
                  />
                  <input
                    ref={inputRef}
                    type="search"
                    value={draft}
                    onChange={(e) => handleDraftChange(e.target.value)}
                    placeholder="Busca por producto, marca o modelo (ej. PS5, Televisión Samsung, Aire acondicionado)..."
                    aria-label="Buscar productos de tecnología en Panamá"
                    className="h-10 w-full bg-transparent px-3 text-[15px] text-[#111315] placeholder:text-[#666D7C] focus:outline-none [&::-webkit-search-cancel-button]:hidden"
                  />
                  {draft ? (
                    <button
                      type="button"
                      onClick={handleClear}
                      aria-label="Limpiar búsqueda"
                      className="mr-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#666D7C] hover:bg-[#EFECE5] hover:text-[#111315] cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  ) : (
                    <kbd className="mr-2 hidden rounded-md border border-[#E7E5DF] bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-[#666D7C] sm:inline-block">
                      /
                    </kbd>
                  )}
                  <button
                    type="submit"
                    className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-lg bg-[#111315] px-4 text-sm font-semibold text-white transition-colors hover:bg-[#24282F] cursor-pointer"
                  >
                    <span>Buscar</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                {visibleSuggestions.length > 0 ? (
                  <ul
                    aria-label="Sugerencias"
                    // Safari no enfoca botones al pulsar: sin esto el blur cierra antes del clic.
                    onMouseDown={(e) => e.preventDefault()}
                    className="absolute inset-x-0 top-full z-30 mt-1.5 overflow-hidden rounded-xl border border-[#E7E5DF] bg-white modal-elevation"
                  >
                    {visibleSuggestions.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          data-suggestion
                          onClick={() => {
                            setSuggestOpen(false);
                            openProduct(item.slug);
                          }}
                          className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-[#F4F3EE] focus-visible:bg-[#F4F3EE] cursor-pointer"
                        >
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center">
                            {item.imageUrl ? (
                              <img
                                src={item.imageUrl}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="max-h-9 max-w-9 object-contain"
                              />
                            ) : null}
                          </span>
                          <span className="line-clamp-2 min-w-0 flex-1 text-xs font-medium text-[#111315]">
                            {item.canonicalName}
                          </span>
                          <span className="shrink-0 font-mono text-xs font-bold tabular-nums">
                            {formatUsd(item.bestPriceCents)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </form>

              <div className="mt-3 flex items-center gap-1.5 overflow-x-auto pb-1 [&>*]:shrink-0 sm:mt-3.5 sm:flex-wrap sm:overflow-visible sm:pb-0">
                <span className="mr-1 text-xs font-medium text-[#666D7C]">
                  Búsquedas rápidas:
                </span>
                {QUICK_SEARCHES.map((term) => {
                  const active = normalizedQ === term.toLowerCase();
                  return (
                    <button
                      key={term}
                      type="button"
                      onClick={() => handleQuickSearch(term)}
                      className={
                        active
                          ? "rounded-full border border-[#C73A1A] bg-[#FEF2EE] px-3 py-1 text-xs font-semibold text-[#B83416] cursor-pointer"
                          : "rounded-full border border-[#E7E5DF] bg-[#FAFAF7] px-3 py-1 text-xs font-medium text-[#525866] transition-colors hover:border-[#D5D2C9] hover:bg-[#F4F3EE] hover:text-[#111315] cursor-pointer"
                      }
                    >
                      {term}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() =>
                    setAiOpen(
                      true,
                      draft.trim()
                        ? `Ayúdame a comparar opciones y encontrar el mejor precio en Panamá para: ${draft.trim()}`
                        : "¿Cuáles son las mejores ofertas reales en Panamá hoy?"
                    )
                  }
                  className="ml-0.5 inline-flex items-center gap-1 rounded-full border border-[#FBCFC3] bg-[#FEF2EE] px-3 py-1 text-xs font-semibold text-[#B83416] transition-colors hover:bg-[#FDE5DC] cursor-pointer"
                >
                  <Sparkles className="h-3 w-3" />
                  <span>Preguntar a Regateo AI</span>
                </button>
              </div>
            </BlurFade>
          </div>

          <BlurFade className="hidden sm:block" delay={0.1} duration={0.36} yOffset={8}>
            <HeroMascotStage
              searchDraft={draft}
              monitoredStoresCount={displayedStoresCount}
            />
          </BlurFade>
        </div>

        {/* Active Panama stores marquee */}
        <div className="mt-6 hidden border-t border-[#E7E5DF] pt-4 sm:block">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#525866]">
              <button
                type="button"
                onClick={() => setActiveView("tiendas")}
                className="inline-flex items-center gap-1.5 font-medium text-[#111315] hover:text-[#C73A1A] cursor-pointer"
              >
                <Store className="h-3.5 w-3.5 text-[#059669]" strokeWidth={2} />
                <span className="font-semibold">
                  <NumberTicker value={displayedStoresCount} /> tiendas
                </span>
                <span className="font-normal text-[#525866]">
                  monitoreadas en Panamá
                </span>
              </button>

              {STAT_DIVIDER}

              <div className="inline-flex items-center gap-1.5">
                <Tag className="h-3.5 w-3.5 text-[#C73A1A]" strokeWidth={2} />
                <span className="min-w-[3ch] font-semibold tabular-nums text-[#111315]">
                  {isLoadingStats ? (
                    "..."
                  ) : (
                    <NumberTicker value={totalProducts} />
                  )}
                </span>
                <span>productos monitoreados</span>
              </div>

              {typeof comparableCount === "number" && comparableCount > 0 ? (
                <>
                  {STAT_DIVIDER}

                  <div className="inline-flex items-center gap-1.5">
                    <Layers className="h-3.5 w-3.5 text-[#059669]" strokeWidth={2} />
                    <span className="font-semibold tabular-nums text-[#111315]">
                      {isLoadingStats
                        ? "..."
                        : comparableCount.toLocaleString("en-US")}
                    </span>
                    <span>comparados en 2+ tiendas</span>
                  </div>
                </>
              ) : null}

              {STAT_DIVIDER}

              <div className="inline-flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5 text-[#666D7C]" strokeWidth={2} />
                <span>
                  Última verificación:{" "}
                  <strong className="font-semibold text-[#111315]">
                    {lastScrapedAt
                      ? formatRelativeEs(lastScrapedAt)
                      : "Barrido diario automático (08:00 UTC)"}
                  </strong>
                </span>
              </div>
              {STAT_DIVIDER}

              <button
                type="button"
                onClick={() => setSuggestStoreOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-full border border-[#E7E5DF] bg-[#FAFAF7] px-3 py-1 font-medium text-[#525866] transition-colors hover:border-[#D5D2C9] hover:bg-[#F4F3EE] hover:text-[#111315] cursor-pointer"
              >
                <MessageSquarePlus className="h-3.5 w-3.5 text-[#059669]" strokeWidth={2} />
                <span>Sugerir tienda</span>
              </button>
            </div>
          </div>

          <div className="mt-3.5">
            <Marquee pauseOnHover durationSeconds={54} gap="0.625rem" repeat={3}>
              {marqueeStores.map((store) => {
                const isSelected = selectedStore === store.slug;
                return (
                  <button
                    key={store.slug}
                    type="button"
                    onClick={() =>
                      setStore(isSelected ? undefined : store.slug)
                    }
                    className={cn(
                      "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition-colors cursor-pointer",
                      isSelected
                        ? "border-[#111315] bg-[#111315] text-white"
                        : "border-[#E7E5DF] bg-[#FAFAF7] text-[#111315] hover:border-[#D5D2C9] hover:bg-[#F4F3EE]"
                    )}
                    title={`Filtrar productos de ${store.name}`}
                  >
                    <span
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ backgroundColor: store.color }}
                    />
                    <span className="font-semibold">{store.name}</span>
                    {store.listingCount !== null ? (
                      <span
                        className={cn(
                          "font-mono text-[11px] tabular-nums",
                          isSelected ? "text-white/75" : "text-[#666D7C]"
                        )}
                      >
                        {store.listingCount.toLocaleString("en-US")}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </Marquee>
          </div>
        </div>
      </div>
    </section>
  );
}
