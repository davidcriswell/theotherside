/* Serve the article template without redirecting the browser. */
export async function onRequestGet(context) {
    const templateURL = new URL('/news-article', context.request.url);

    const response = await context.env.ASSETS.fetch(
        new Request(templateURL, { method: 'GET' })
    );

    return response;
}
