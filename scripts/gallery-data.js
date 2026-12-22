/**
 * The gallery's pictures, newest first. The list itself is gallery/list.json,
 * made from the files in gallery/ (see the README there). The minute in the
 * address keeps an old copy from lingering in somebody's cache.
 */
const list = new URL(`../gallery/list.json?t=${Math.floor(Date.now() / 60000)}`, import.meta.url);

export const galleryArtworks = await fetch(list)
  .then((answer) => answer.json())
  .catch(() => []);
