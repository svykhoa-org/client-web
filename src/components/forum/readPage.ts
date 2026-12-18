// Page number lives in `?page=` so a list page can be shared, reloaded and
// returned to with Back. Page 1 drops the param to keep the URL clean.
export const readPage = (params: URLSearchParams) => {
  const page = Number.parseInt(params.get('page') ?? '1', 10)
  return Number.isFinite(page) && page > 0 ? page : 1
}
