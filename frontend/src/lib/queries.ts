import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api'
import type { Me, OnboardingIn, Plan } from '@/lib/types'

/** Query keys in one place, so invalidation after a mutation can't miss one. */
export const keys = {
  me: ['me'] as const,
  goals: ['goals'] as const,
  todayPlan: ['plans', 'today'] as const,
}

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => api<Me>('/api/me'), staleTime: 5 * 60_000 })
}

export function useTodayPlan() {
  return useQuery({ queryKey: keys.todayPlan, queryFn: () => api<Plan>('/api/plans/today') })
}

export function useCompleteOnboarding() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: OnboardingIn) =>
      api<Me>('/api/me/onboarding', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (me) => {
      queryClient.setQueryData(keys.me, me)
      queryClient.invalidateQueries({ queryKey: keys.goals })
      queryClient.invalidateQueries({ queryKey: keys.todayPlan })
    },
  })
}
