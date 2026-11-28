// Server-side TMDB search, so the API key never reaches the browser. Vercel
// deploys every file in api/ as a serverless function, so this answers at
// /api/tmdb; under `npm run dev` / `preview`, vite.config.ts mounts the same
// handler. The key is TMDB_API_KEY — deliberately not VITE_-prefixed, since
// Vite copies every VITE_ variable the client code reads into the bundle.
//
// It only does what the Add search needs — search/movie or search/tv with a
// short query — so it can't be used as a general-purpose TMDB proxy.

const KINDS = new Set(['movie', 'tv'])
const MAX_QUERY = 100

function json(body: unknown, status: number): Response {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } })
}

export async function GET(request: Request): Promise<Response> {
  // Browsers say where a request came from in Sec-Fetch-Site, and a page
  // can't override it, so other websites can't use this from their visitors'
  // browsers. Scripts outside a browser can omit it — they still only get
  // public search results and never see the key.
  const site = request.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin') return json({ error: 'Forbidden' }, 403)

  const params = new URL(request.url).searchParams
  const kind = params.get('type') ?? ''
  const query = (params.get('query') ?? '').trim()
  if (!KINDS.has(kind) || !query || query.length > MAX_QUERY) return json({ error: 'Bad request' }, 400)

  const key = process.env.TMDB_API_KEY
  if (!key) return json({ error: 'Search is not configured' }, 500)

  const upstream = new URL(`https://api.themoviedb.org/3/search/${kind}`)
  upstream.searchParams.set('api_key', key)
  upstream.searchParams.set('query', query)
  upstream.searchParams.set('include_adult', 'false')

  let res: Response
  try {
    res = await fetch(upstream)
  } catch {
    return json({ error: 'TMDB unreachable' }, 502)
  }
  if (!res.ok) return json({ error: 'TMDB request failed' }, 502)

  // Vercel's CDN keys its cache on the full URL, so the same search from
  // anyone is answered from the edge for a day without spending the key.
  return new Response(await res.text(), {
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'public, s-maxage=86400, stale-while-revalidate=604800',
    },
  })
}
