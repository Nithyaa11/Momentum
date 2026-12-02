import { type QueryClient, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api'
import type {
  Completion,
  Goal,
  GoalInput,
  Me,
  OnboardingIn,
  Outcome,
  Plan,
  PlanItem,
  SkipReason,
} from '@/lib/types'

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

/** All goals (every status). Screens filter locally, so archiving is instant. */
export function useGoals() {
  return useQuery({ queryKey: keys.goals, queryFn: () => api<Goal[]>('/api/goals') })
}

export function useCreateGoal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (body: GoalInput) =>
      api<Goal>('/api/goals', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (goal) => {
      queryClient.setQueryData<Goal[]>(keys.goals, (goals) => (goals ? [...goals, goal] : goals))
      queryClient.invalidateQueries({ queryKey: keys.goals })
    },
  })
}

type GoalPatch = { id: number } & Partial<GoalInput & Pick<Goal, 'status'>>

/** Updates the list immediately and rolls back if the server says no. */
export function useUpdateGoal() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ id, ...patch }: GoalPatch) =>
      api<Goal>(`/api/goals/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),
    onMutate: async ({ id, ...patch }) => {
      await queryClient.cancelQueries({ queryKey: keys.goals })
      const previous = queryClient.getQueryData<Goal[]>(keys.goals)
      queryClient.setQueryData<Goal[]>(keys.goals, (goals) =>
        goals?.map((goal) => (goal.id === id ? { ...goal, ...patch } : goal)),
      )
      return { previous }
    },
    onError: (_error, _patch, context) => {
      if (context?.previous) queryClient.setQueryData(keys.goals, context.previous)
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: keys.goals }),
  })
}

export function useAcceptPlan() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (date: string) => api<Plan>(`/api/plans/${date}/accept`, { method: 'POST' }),
    onSuccess: (plan) => queryClient.setQueryData(keys.todayPlan, plan),
  })
}

export type CheckInBody = {
  outcome: Outcome
  actual_minutes?: number
  skip_reason?: SkipReason
  note?: string
}

/** Puts a completion on one item of the cached plan, so the UI changes before the server answers. */
function patchItem(
  queryClient: QueryClient,
  itemId: number,
  completion: (item: PlanItem) => Completion | null,
) {
  queryClient.setQueryData<Plan>(
    keys.todayPlan,
    (plan) =>
      plan && {
        ...plan,
        items: plan.items.map((item) =>
          item.id === itemId ? { ...item, completion: completion(item) } : item,
        ),
      },
  )
}

/** Optimistic: shows the check-in instantly, rolls back if the server says no.
 *  Check-ins return the whole plan, so the cache is then replaced with the real thing. */
export function useCheckIn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ itemId, ...body }: CheckInBody & { itemId: number }) =>
      api<Plan>(`/api/plan-items/${itemId}/checkin`, { method: 'PUT', body: JSON.stringify(body) }),
    onMutate: async ({ itemId, ...body }) => {
      await queryClient.cancelQueries({ queryKey: keys.todayPlan })
      const previous = queryClient.getQueryData<Plan>(keys.todayPlan)
      patchItem(queryClient, itemId, (item) => ({
        outcome: body.outcome,
        actual_minutes: body.actual_minutes ?? (body.outcome === 'done' ? item.planned_minutes : 0),
        skip_reason: body.skip_reason ?? null,
        note: body.note ?? null,
        completed_at: new Date().toISOString(),
      }))
      return { previous }
    },
    onError: (_error, _vars, context) => {
      if (context?.previous) queryClient.setQueryData(keys.todayPlan, context.previous)
    },
    onSuccess: (plan) => queryClient.setQueryData(keys.todayPlan, plan),
  })
}

export function useUndoCheckIn() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (itemId: number) =>
      api<Plan>(`/api/plan-items/${itemId}/checkin`, { method: 'DELETE' }),
    onMutate: async (itemId) => {
      await queryClient.cancelQueries({ queryKey: keys.todayPlan })
      const previous = queryClient.getQueryData<Plan>(keys.todayPlan)
      patchItem(queryClient, itemId, () => null)
      return { previous }
    },
    onError: (_error, _itemId, context) => {
      if (context?.previous) queryClient.setQueryData(keys.todayPlan, context.previous)
    },
    onSuccess: (plan) => queryClient.setQueryData(keys.todayPlan, plan),
  })
}
