import type { MetadataRoute } from 'next'

const siteUrl = 'https://www.ibstreaming.com.br'

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    {
      url: siteUrl,
      changeFrequency: 'weekly',
      priority: 1,
    },
  ]
}
