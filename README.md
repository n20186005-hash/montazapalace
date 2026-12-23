# Montaza Palace visitor guide

Independent, unofficial educational visitor information in Arabic and English. This website does not operate the gardens, sell admission, take bookings or represent a government service. The gardens guide discloses its optional commission-earning tour link.

## Development

Use the declared exact Node 24.20.0 and pnpm 11.25.0. Keep the committed dependency lock and native-build policy.

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm build
pnpm verify:source
```

The site remains static Astro with Tailwind and TypeScript. Eight existing normal pages are paired by topic, with localized error documents. The default Wrangler configuration runs the small Worker before static assets to normalize existing HTTP/www and path aliases and return genuine localized 404 responses. The Worker project is `montazapalace`.

The original deployment command is retained in package.json. A successful build or dry run does not establish production activation or browser acceptance.

## Content and services

Dated Maps information is attributed, not a promise of palace-interior access, admission charges or safety. Sources and editorial check date appear on both homepages. Photograph credit, source, licence, capture date and visual-crop notice appear beside each use; see PHOTO-SOURCES.md for the source inventory.

Google Analytics settings verify saved permission before loading the tag in a separate same-origin frame. Refusal disables the tag and removes the frame before saving. The service worker caches successful public pages under their own addresses and leaves the analytics frame out of its cache. The gardens guide links to the World Meteorological Organization forecast without embedding a weather service.
