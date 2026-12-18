import type { BaseModel } from './BaseModel'

// FIXME: ĐỔi thành uppercase
export enum UserRole {
  SuperAdmin = 'super_admin',
  Admin = 'admin',
  Instructor = 'instructor',
  User = 'user',
  Mod = 'mod',
}

// FIXME: ĐỔi thành uppercase
export enum UserStatus {
  Active = 'active',
  Inactive = 'inactive',
  Banned = 'banned',
}

export interface UserStats {
  postCount?: number
  followerCount?: number
  viewCount?: number
  rating?: number
}

export interface User extends BaseModel {
  fullName: string
  email: string
  role?: UserRole
  status?: UserStatus
  // Avatar URL as the server sends it (an uploaded photo or the Google picture).
  avatar?: string | null
  // Older mock/featured-user data only; the API never sends this field.
  avatarUrl?: string
  // Self-declared public profile text (PATCH /auth/profile).
  headline?: string | null
  bio?: string | null
  isTwoFactorEnabled?: boolean
  stats?: UserStats
  specialization?: string
  certificates?: string[]
  workplaces?: string[]
}

export interface Author {
  id: string
  fullName: string
  avatarUrl?: string
}
