# Offline OpenFilm library for No996 Studio

This is a data directory, not an OpenFilm runtime. It combines locally bundled
OpenFilm 0.4.0 authoring assets (with their original IDs) and the four catalog
items shipped by OpenFilm 0.5.2. The pinned 0.5.2 definitions take precedence
where those IDs overlap. The model, voice, and search vocabulary JSON files
come from the official 0.5.2 npm package, not the old checkout.

See LICENSE.md and the OFL notices shipped next to the bundled fonts. The
old remote music, sound and Fluent Emoji catalogs and semantic vectors are
not bundled. The remaining templates can still reference optional music from
an existing local cache; this directory does not download it.

The Host points 0.5.2's OPENFILM_BUILT_IN_LIBRARY at this directory. This does
not alter the official npm kernel, user caches, or the 0.4.0 rollback copy.
