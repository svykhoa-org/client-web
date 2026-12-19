import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'

import { useAuthStore } from '@/stores/authStore'

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1, // Thử lại 1 lần nếu lỗi
      refetchOnWindowFocus: false, // Tránh fetch lại khi switch tab
      staleTime: 1000 * 60 * 5, // Dữ liệu được coi là "mới" trong 5 phút
      gcTime: 1000 * 60 * 10, // Giữ trong cache 10 phút trước khi xóa hẳn
    },
  },
})

// Cached answers belong to whoever was signed in when they were fetched. Drop them whenever that
// changes (sign-out, session ended by the server, another account signing in), so the next person
// on this browser never sees the previous one's data.
useAuthStore.subscribe((current, previous) => {
  if (current.state.user?.id !== previous.state.user?.id) {
    queryClient.clear()
  }
})

// Another tab signed out, signed in or refreshed the token: it wrote the persisted auth state, so
// load it here too. Without this the tab keeps showing the old account until reloaded.
if (typeof window !== 'undefined') {
  window.addEventListener('storage', event => {
    if (event.key === useAuthStore.persist.getOptions().name) {
      void useAuthStore.persist.rehydrate()
    }
  })
}

export const TanstackProvider = ({ children }: { children: React.ReactNode }) => {
  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ReactQueryDevtools initialIsOpen={false} />
    </QueryClientProvider>
  )
}
