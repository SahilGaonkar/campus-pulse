export type UserRole = 'student' | 'faculty' | 'dept_coordinator' | 'office_staff' | 'admin';

type Table<Row, Insert = Partial<Row>, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Profile = {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  is_verified: boolean;
  designation: string | null;
  department_id: string | null;
  course_id: string | null;
  semester: number | null;
  notification_prefs: Record<string, boolean>;
  created_at: string;
};

export type Department = { id: string; code: string; name: string };
export type Course = Department & { department_id: string; total_semesters: number };

export type StaffRole = Extract<UserRole, 'faculty' | 'dept_coordinator' | 'office_staff'>;
export type RoleRequest = {
  id: string;
  user_id: string;
  requested_role: StaffRole;
  staff_id: string;
  designation: string;
  department_id: string;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type Database = {
  public: {
    Tables: {
      departments: Table<Department>;
      courses: Table<Course>;
      profiles: Table<Profile>;
      role_requests: Table<RoleRequest,
        Pick<RoleRequest, 'user_id' | 'requested_role' | 'staff_id' | 'designation' | 'department_id'>,
        Pick<RoleRequest, 'status'>>;
      categories: Table<Category>;
      announcements: Table<Announcement>;
      announcement_versions: Table<Version>;
      announcement_attachments: Table<Attachment>;
      saved_deadlines: Table<{ user_id: string; announcement_id: string; created_at: string }>;
      student_queries: Table<StudentQuery>;
    };
    Views: Record<never, never>;
    Functions: { increment_view: { Args: { p_announcement_id: string }; Returns: undefined } };
    Enums: { user_role: UserRole };
    CompositeTypes: Record<never, never>;
  };
};

export type Category = { id: string; name: string; slug: string; icon: string; color_hex: string; sort_order: number };
export type AnnouncementStatus = 'current' | 'updated' | 'expired' | 'archived';
export type QueryStatus = 'pending' | 'in_review' | 'resolved';
export type Audience = Pick<Profile, 'department_id' | 'course_id' | 'semester'>;
export type Announcement = Audience & {
  id: string; title: string; body: string; category_id: string; publisher_id: string;
  event_date: string | null; event_time: string | null; location: string | null;
  deadline_at: string | null; expires_at: string | null; status: AnnouncementStatus;
  authority_level: number; conflict_key: string | null; version_number: number;
  last_change_summary: string | null; view_count: number; created_at: string; updated_at: string;
};
export type Attachment = {
  id: string; announcement_id: string; file_name: string; file_url: string;
  file_size_bytes: number | null; mime_type: string | null; created_at: string;
};
export type Version = {
  id: string; announcement_id: string; version_number: number; changed_by: string | null;
  change_summary: string; diff_json: Record<string, { old: unknown; new: unknown }>;
  snapshot: Record<string, unknown>; created_at: string;
};
export type StudentQuery = {
  id: string; student_id: string; category_id: string; announcement_id: string | null;
  subject: string; description: string; status: QueryStatus; staff_response: string | null;
  resolved_by: string | null; created_at: string; updated_at: string;
};
