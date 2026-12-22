import type { MetadataRoute } from "next";
import { absoluteUrl, getSeoConfig } from "@/lib/seo";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const config = getSeoConfig();
  if (!config.indexable) return [];
  return [{ url: absoluteUrl("/", config) }];
}
