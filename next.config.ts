import type { NextConfig } from 'next'

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Un export WhatsApp de plusieurs mois dépasse largement la limite de 1 Mo
      // par défaut. 12 Mo couvre un groupe très actif sur un an.
      bodySizeLimit: '12mb',
    },
  },
}

export default nextConfig
