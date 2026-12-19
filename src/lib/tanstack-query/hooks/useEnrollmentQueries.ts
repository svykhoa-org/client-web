// src/lib/tanstack-query/hooks/useEnrollmentQueries.ts
import { useQuery } from '@tanstack/react-query'

import { useAuthStore } from '@/stores/authStore'
import { queryKeys } from '@/lib/tanstack-query'
import { getMyEnrollment } from '@/services/enrollment/getMyEnrollment'
import { getMyCourses } from '@/services/enrollment'

export const useMyCourses = () => {
  return useQuery({
    queryKey: queryKeys.enrollment.myCourses(),
    queryFn: getMyCourses,
  })
}

export const useMyEnrollment = (courseId: string) => {
  const isAuthenticated = useAuthStore(store => store.state.isAuthenticated)
  return useQuery({
    queryKey: queryKeys.enrollment.myEnrollment(courseId),
    queryFn: () => getMyEnrollment(courseId),
    enabled: !!courseId && isAuthenticated,
    staleTime: 1000 * 60 * 2,
    retry: false,
  })
}
