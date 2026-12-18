import RouteConfig from '@/constants/RouteConfig'

/** Element id of a category group on /forum, used by the group crumb. */
export const forumGroupAnchor = (groupId: string) => `group-${groupId}`

/** Link to a category group on /forum (the group has no page of its own). */
export const forumGroupPath = (groupId: string) =>
  `${RouteConfig.ForumPage.path}#${forumGroupAnchor(groupId)}`
