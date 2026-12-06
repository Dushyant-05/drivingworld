import { MetadataRoute } from 'next';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = 'https://drivingworld.xyz';
  return [
    {
      url: `${baseUrl}`,
      lastModified: new Date('2026-12-06T00:00:00.000Z'),
      changeFrequency: 'weekly',
      priority: 1.0,
    },
  ];
}
