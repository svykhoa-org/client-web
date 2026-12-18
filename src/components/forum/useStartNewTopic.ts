import RouteConfig from '@/constants/RouteConfig'
import { useAuth } from '@/hooks/useAuth'
import { useForumComposerStore } from '@/stores/forumComposerStore'
import { useNavigate } from 'react-router'

// Opens the docked composer for a new topic, or sends a guest to log in first
// (createThread would 401 otherwise).
export const useStartNewTopic = () => {
  const navigate = useNavigate()
  const { isAuthenticated } = useAuth()
  const openNew = useForumComposerStore(s => s.openNew)

  return (subCategoryId?: string) => {
    if (!isAuthenticated) {
      navigate(
        `${RouteConfig.LoginPage.path}?redirect=${encodeURIComponent(window.location.pathname)}`,
      )
      return
    }
    openNew(subCategoryId)
  }
}
