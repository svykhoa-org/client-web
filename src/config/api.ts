const parentDomain = (host: string) => host.split('.').slice(1).join('.')

// One build serves several storefront domains. Each should call the API host that sits under the
// same parent domain as the page (www.example.com -> api.example.com): the refresh-token cookie
// is then first-party, which browsers that block third-party cookies require. The hosts are
// listed in VITE_API_BASE_URLS (comma-separated); with no match, VITE_API_BASE_URL is used.
const resolveBaseURL = () => {
  const fallback = import.meta.env.VITE_API_BASE_URL || 'http://localhost:3000'
  if (typeof window === 'undefined') return fallback

  const pageParent = parentDomain(window.location.hostname)
  if (!pageParent) return fallback

  const sameSite = (import.meta.env.VITE_API_BASE_URLS ?? '')
    .split(',')
    .map(url => url.trim())
    .find(url => {
      try {
        return parentDomain(new URL(url).hostname) === pageParent
      } catch {
        return false
      }
    })
  return sameSite ?? fallback
}

export const apiConfig = {
  baseURL: resolveBaseURL(),
  apiKey: import.meta.env.VITE_API_KEY,
  apiVersion: 'v1',
  timeout: 10000,

  // Build full API URL
  get apiBaseURL() {
    const normalizedBaseURL = this.baseURL.replace(/\/+$/, '')
    const apiPath = `/api/${this.apiVersion}`

    // Avoid duplicating /api/v1 when env already includes the API prefix.
    if (normalizedBaseURL.endsWith(apiPath)) {
      return normalizedBaseURL
    }

    return `${normalizedBaseURL}${apiPath}`
  },
}
