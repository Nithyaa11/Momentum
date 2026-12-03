import { Route, Routes } from 'react-router'

import { AppLayout } from '@/components/AppLayout'
import { GoalDetailPage } from '@/pages/GoalDetailPage'
import { GoalsPage } from '@/pages/GoalsPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { NowPage } from '@/pages/NowPage'
import { PlaceholderPage } from '@/pages/PlaceholderPage'
import { PlanMyDayPage } from '@/pages/PlanMyDayPage'
import { TodayPage } from '@/pages/TodayPage'
import { WelcomePage } from '@/pages/WelcomePage'

export default function App() {
  return (
    <Routes>
      <Route path="welcome" element={<WelcomePage />} />
      <Route element={<AppLayout />}>
        <Route index element={<NowPage />} />
        <Route path="today" element={<TodayPage />} />
        <Route path="today/plan" element={<PlanMyDayPage />} />
        <Route path="goals" element={<GoalsPage />} />
        <Route path="goals/:goalId" element={<GoalDetailPage />} />
        <Route path="progress" element={<PlaceholderPage title="Progress" comingOn="Dec 24" />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}
