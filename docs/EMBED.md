# Core profile embed

Anyone can show a vessel's Core profile (specifications and equipment) on another website.

The page is `embed.html?id=` plus a vessel id, for example `embed.html?id=MV-0423`. `embed.html?id=DEMO-KAHUNA` shows Big Kahuna, a fictitious demonstration vessel. A sample host page is `embed-demo.html`. Operators can copy an iframe snippet from the bottom of `operators.html`.

Questions: ships@oceandata.org.

## Open access

ResearchVessels.org is a static site (GitHub Pages). There is no server that can check a secret, and a key placed in the page would not stay secret. The embed is therefore open to anyone. No API key or sign-up is needed.

The embed shows only information that is already public on ResearchVessels.org. It uses the same prefill as the operator portal: registry fields, public extra specs, and public equipment cards. It does not show private survey answers, serial numbers, or personnel records. Big Kahuna is demo data, not a real ship.

The embedded view updates when the public profile changes, because the iframe loads the current page.

## Framing

`embed.html` is meant to be placed in an iframe on another site. Its content security policy does not set `frame-ancestors`, and the page does not set `X-Frame-Options`. Other pages on the site keep `frame-ancestors 'none'`.

`_headers` (Cloudflare Pages and Netlify; GitHub Pages ignores that file) overrides the site-wide `X-Frame-Options: DENY` for `/embed.html` and adds `frame-ancestors *`, so an outside site can frame that one page.

## Future gating

If restricted embeds are ever needed, they could be added with a small Cloudflare Worker that checks the requesting site (for example the `Referer` or `Origin` of the frame) and allows or refuses the response. That is not in place today. The static files themselves still cannot hide a key.
