// Starlight leaves pages with `draft: true` out of production builds. Every list built from the docs
// collection must skip them too, or it links to pages that don't exist.
export const published = (d: { data: { draft?: boolean } }) => !(import.meta.env.PROD && d.data.draft);
