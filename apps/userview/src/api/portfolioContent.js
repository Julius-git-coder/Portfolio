import { useEffect, useRef, useState } from "react";

const API_BASE = "/api/v1/portfolio-content";

const toSlug = (value) => String(value || "")
  .normalize("NFKD")
  .replace(/[\u0300-\u036f]/g, "")
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, "-")
  .replace(/^-|-$/g, "");

const fallbackSlug = (section, item, index) => {
  if (item.slug) return item.slug;
  if (section === "experience") return toSlug(`${item.company || ""} ${item.title || ""} ${item.year || ""}`);
  return toSlug(item.title || item.name || item.label || `${item.company || ""}-${item.year || index}`);
};

const shadeColor = (hex, factor = 0.72) => {
  const channels = hex.slice(1).match(/.{2}/g)?.map((channel) => (
    Math.round(parseInt(channel, 16) * factor).toString(16).padStart(2, "0")
  ));
  return channels ? `#${channels.join("")}` : hex;
};

export function gradientColorStyle(value, direction = "to right") {
  if (!/^#[\da-f]{6}$/i.test(value || "")) return undefined;
  return {
    backgroundImage: `linear-gradient(${direction}, ${value}, ${shadeColor(value)})`,
  };
}

export function usePortfolioContent(section, fallback) {
  const fallbackRef = useRef(fallback);
  const [items, setItems] = useState(fallback);
  fallbackRef.current = fallback;

  useEffect(() => {
    let active = true;
    fetch(`${API_BASE}/${encodeURIComponent(section)}`, {
      headers: { Accept: "application/json" },
      cache: "no-store",
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) {
          throw new Error(payload.message || "Portfolio content is unavailable.");
        }
        return payload;
      })
      .then(({ items: managedItems = [], hidden_slugs: hiddenSlugs = [] }) => {
        if (!active) return;
        const merged = new Map(
          fallbackRef.current.map((item, index) => {
            const slug = fallbackSlug(section, item, index);
            return [slug, { ...item, slug, sort_order: index * 10 }];
          }),
        );
        hiddenSlugs.forEach((slug) => merged.delete(slug));
        managedItems.forEach((item) => {
          merged.set(item.slug, { ...merged.get(item.slug), ...item.content, slug: item.slug, sort_order: item.sort_order });
        });
        setItems([...merged.values()].sort((a, b) => a.sort_order - b.sort_order));
      })
      .catch((error) => {
        console.error(`Could not load ${section} portfolio content:`, error);
        if (active) setItems(fallbackRef.current);
      });

    return () => {
      active = false;
    };
  }, [section]);

  return items;
}
