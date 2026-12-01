// Cloudflare Pages Function: same-origin Steam news proxy.
const APP = 2764750;
const NEWS = 'https://api.steampowered.com/ISteamNews/GetNewsForApp/v2/';
const EVENTS = 'https://store.steampowered.com/events/ajaxgetpartnereventspageable/';

function category(title, type) {
    if (/patch notes|hotfix|bug fixes/i.test(title) || type === 12) return 'Patch Notes';
    if (/development|devlog|dev update|tutorial|roadmap/i.test(title)) return 'Development';
    if (/weekend|community event|holiday/i.test(title)) return 'Events';
    return 'Announcements';
}

async function getJSON(url) {
    const response = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw new Error('Steam returned ' + response.status);
    return response.json();
}

export async function onRequestGet({ request, waitUntil }) {
    const cache = caches.default;
    const key = new Request(new URL('/api/news', request.url));
    const cached = await cache.match(key);
    if (cached) return cached;
    try {
        const posts = new Map();
        let end = Math.floor(Date.now() / 1000) + 1;
        let complete = false;
        // Bound upstream requests; report whether the archive reached its end.
        for (let page = 0; page < 10; page++) {
            const data = await getJSON(`${NEWS}?appid=${APP}&count=100&maxlength=0&enddate=${end}`);
            const items = data.appnews?.newsitems;
            if (!Array.isArray(items)) throw new Error('Unexpected Steam response');
            for (const item of items) {
                if (item.feedname !== 'steam_community_announcements') continue;
                posts.set(String(item.gid), {
                    id: String(item.gid), title: item.title, date: item.date,
                    body: item.contents || '', url: item.url,
                    category: category(item.title), cover: null
                });
            }
            if (items.length < 100) { complete = true; break; }
            const next = Math.min(...items.map(item => Number(item.date))) - 1;
            if (!Number.isFinite(next) || next >= end) break;
            end = next;
        }
        // Best-effort enrichment from Steam's undocumented event endpoint.
        // Never let an unavailable event endpoint break the news feed.
        try {
            for (let offset = 0; offset < 1000; offset += 50) {
                const data = await getJSON(`${EVENTS}?appid=${APP}&offset=${offset}&count=50&l=english`);
                const events = data.events;
                if (!Array.isArray(events) || !events.length) break;
                for (const event of events) {
                    const announcement = event.announcement_body || {};
                    const id = String(announcement.gid || '');
                    const post = posts.get(id);
                    if (!post) continue;
                    let meta = {};
                    try { meta = typeof event.jsondata === 'string' ? JSON.parse(event.jsondata) : event.jsondata || {}; } catch {}
                    const hash = meta.localized_capsule_image?.[0];
                    const clan = String(event.clan_steamid || announcement.clanid || '');
                    if (typeof hash === 'string' && /^[a-f0-9]+\.(jpg|jpeg|png|webp|gif)$/i.test(hash) && /^\d+$/.test(clan)) {
                        const account = String(BigInt(clan) & 0xffffffffn);
                        post.cover = `https://clan.cloudflare.steamstatic.com/images/${account}/${hash}`;
                    }
                    post.category = category(post.title, event.event_type);
                }
                if (events.length < 50) break;
            }
        } catch (error) { console.warn('Event enrichment unavailable', error.message); }
        const response = Response.json({ posts: [...posts.values()], complete }, { headers: { 'Cache-Control': 'public, max-age=600' } });
        waitUntil(cache.put(key, response.clone()).catch(() => {}));
        return response;
    } catch (error) {
        return Response.json({ error: 'Steam updates are temporarily unavailable.' }, { status: 502, headers: { 'Cache-Control': 'no-store' } });
    }
}
