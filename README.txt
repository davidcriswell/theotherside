THE OTHER SIDE — NEWS UPDATE

Keep your existing fonts/ folder (not included in the supplied files).
The five existing game images are included under assets/. Keep any other assets.
The supplied index.html was updated; styles.css and script.js are unchanged.
New files: news.html, news.css, news.js, functions/api/news.js.

DEPLOYMENT
Cloudflare Pages dashboard drag-and-drop does not deploy Pages Functions.
For an existing Direct Upload Pages project, use Wrangler from this folder:
  npx wrangler login
  npx wrangler pages dev .
  npx wrangler pages deploy . --project-name YOUR_EXISTING_PROJECT_NAME
Use the actual project name in your dashboard. This does not require a new project.
For Git-integrated Pages, commit these files with functions/ at repository root,
no build command, and output directory set to the static site root.
Do not deploy the ZIP itself via dashboard drag-and-drop if you need the API.

TEST
Open the local Wrangler URL, then /api/news (JSON), /news.html, and the homepage.
Check cover artwork, category labels, search, article media, mobile menu and fallback.
The API caches successful responses for 10 minutes. It fetches up to 1000 news
items per cache refresh and attempts to enrich matching event cover images.
The Steam event endpoint is undocumented; live responses were not verified here.
Categories use title heuristics plus patch event type, not guaranteed exact labels.
Supported BBCode is intentionally limited; unsupported media can be viewed on Steam.
Search covers titles and full text of retrieved posts; no keyword highlighting yet.
The supplied homepage has a static hero, not the earlier slideshow; left unchanged.
The existing preview footer and support/guide placeholders remain unchanged.
