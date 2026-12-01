/* Serve the article template while preserving the requested article URL. */
export async function onRequestGet(context) {
    const templateURL = new URL('/news-article', context.request.url);
    const response = await context.env.ASSETS.fetch(
        new Request(templateURL, { method: 'GET', redirect: 'follow' })
    );

    if (!response.ok) {
        return new Response('Article template unavailable.', { status: 502 });
    }

    return new Response(response.body, {
        status: 200,
        headers: response.headers
    });
}
