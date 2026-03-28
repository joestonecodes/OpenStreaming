export function slugify(input: string) {
  return input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
}

export function buildUniqueSlug(input: string, suffix?: string) {
  const base = slugify(input) || "workspace";
  return suffix ? `${base}-${suffix}` : base;
}
