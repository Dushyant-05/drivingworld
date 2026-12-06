export async function GET() {
  const txt = `User-Agent: *
Allow: /

Sitemap: https://drivingworld.xyz/sitemap.xml
`;

  return new Response(txt, {
    status: 200,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
    },
  });
}
