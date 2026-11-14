export type AnnouncementType = 'START' | 'WAIT' | 'PAUSED' | 'GATE' | 'INFO' | 'ENDED';

export interface Announcement {
  id: string;
  message: string;
  type: AnnouncementType;
  is_active: boolean;
  created_at: string;
  created_by?: string | null;
  gate_name?: string | null;
  school_id?: string | null;
}

export type ConnectionStatus = 'connected' | 'connecting' | 'disconnected';

export type UserRole = 'admin' | 'sender';

export interface SchoolRecord {
  id: string;
  slug: string;
  name: string;
  sub_title: string;
  logo_url?: string | null;
  gates: string[];
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  id: string;
  user_id: string;
  full_name: string;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  school_id?: string | null;
  is_super_admin?: boolean;
  created_at: string;
  updated_at: string;
}

export interface StaffUser {
  id: string;
  name: string;
  role: UserRole;
  email: string;
  must_change_password?: boolean;
  is_active?: boolean;
  school_id?: string | null;
  is_super_admin?: boolean;
}

export interface SenderAccount {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  is_active: boolean;
  must_change_password: boolean;
  school_id?: string | null;
  school_name?: string | null;
  is_super_admin?: boolean;
  created_at: string;
  last_login?: string | null;
}

export interface SchoolInfo {
  id?: string;
  slug?: string;
  name: string;
  subTitle: string;
  logoUrl?: string | null;
  gates: string[];
}

export interface QuickAnnouncementItem {
  id: string;
  title: string;
  message: string;
  type: AnnouncementType;
  category: 'start' | 'wait' | 'paused' | 'gate' | 'bus' | 'ended';
}
