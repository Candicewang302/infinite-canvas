export default async function middleware(request) {
    const username = process.env.CANVAS_AUTH_USERNAME;
    const password = process.env.CANVAS_AUTH_PASSWORD;

    if (!username || !password) {
        return new Response("画布登录尚未配置。", { status: 503 });
    }

    const authorization = request.headers.get("authorization") ?? "";
    const expected = `Basic ${btoa(`${username}:${password}`)}`;
    const encoder = new TextEncoder();
    const [actualHash, expectedHash] = await Promise.all(
        [authorization, expected].map(async (value) =>
            new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value))),
        ),
    );
    let difference = 0;
    for (let index = 0; index < expectedHash.length; index++) {
        difference |= actualHash[index] ^ expectedHash[index];
    }

    if (difference === 0) {
        return new Response(null, { headers: { "x-middleware-next": "1" } });
    }

    return new Response("请登录无限画布。", {
        status: 401,
        headers: {
            "Cache-Control": "no-store",
            "WWW-Authenticate": 'Basic realm="Infinite Canvas", charset="UTF-8"',
        },
    });
}
