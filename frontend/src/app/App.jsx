import { useEffect } from 'react'
import { QueryClientProvider } from '@tanstack/react-query'
import { RouterProvider } from 'react-router-dom'
import { queryClient } from '../lib/queryClient'
import { appwriteConfigured } from '../lib/appwrite'
import { useAuthStore } from '../stores/authStore'
import { router } from './router'

export default function App() {
  const init = useAuthStore((s) => s.init)
  useEffect(() => {
    if (appwriteConfigured) init()
    else useAuthStore.setState({ status: 'unauthenticated' })
  }, [init])

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}
