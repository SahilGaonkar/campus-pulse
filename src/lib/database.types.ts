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
  year: number | null;
  semester: number | null;
  institutional_id?: string | null;
  roll_number?: string | null;
  notification_prefs: Record<string, boolean>;
  created_at: string;
};

export type Department = { id: string; code: string; name: string };
export type Course = Department & { department_id: string; total_semesters: number };

export type StaffRole = Extract<UserRole, 'faculty' | 'dept_coordinator' | 'office_staff' | 'admin'>;
export type RoleRequest = {
  id: string;
  user_id: string;
  requested_role: StaffRole;
  staff_id: string;
  designation: string;
  department_id: string;
  scope_details: string | null;
  status: 'pending' | 'approved' | 'rejected';
  reviewed_by: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export type AssessmentTrack = 'theory' | 'lab';
export type CourseType = AssessmentTrack | 'theory_lab';
export type SubjectCredits = { course_type: CourseType; theory_credits: number; lab_credits: number };
export type AssessmentRule = 'best_k_of_n' | 'sum_all';
export type AssessmentConfig = {
  id: string; subject_id: string; track: AssessmentTrack; sea_max_marks: number; isa_max_marks: number;
  isa_rule_type: AssessmentRule; isa_best_k: number; isa_total_n: number; revision: number;
};
export type IsaSlot = { id: string; config_id: string; position: number | null; label: string; slot_max_marks: number };
export type IsaPart = { id: string; config_id: string; slot_id: string; position: number | null; label: string; max_marks: number };
export type StudentMark = {
  id: string; config_id: string; student_id: string; subdivision_id: string | null;
  isa_obtained_marks: number | null; sea_obtained_marks: number | null;
};
type AssessmentPartInput = { id?: string; label: string; max: number };
export type AssessmentSlotInput = AssessmentPartInput & { parts: AssessmentPartInput[] };

export type Subject = SubjectCredits & {
  id: string;
  code: string;
  title: string;
  course_id: string;
  year: number;
  semester: number;
  faculty_id: string;
  join_code: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type SubjectEnrollment = {
  subject_id: string;
  student_id: string;
  joined_at: string;
};

export type SubjectPostType = 'announcement' | 'assignment' | 'syllabus' | 'exam';

export type SubjectPost = {
  id: string;
  subject_id: string;
  author_id: string;
  post_type: SubjectPostType;
  title: string;
  body: string;
  event_date: string | null;
  event_time: string | null;
  location: string | null;
  deadline_at: string | null;
  max_marks?: number | null;
  target_student_ids?: string[] | null;
  is_edited?: boolean;
  last_change_summary?: string | null;
  created_at: string;
  updated_at: string;
};

export type SubjectThread = {
  id: string;
  subject_id: string;
  author_id: string;
  title: string;
  created_at: string;
  updated_at: string;
  is_edited?: boolean;
};

export type SubjectMessage = {
  id: string;
  thread_id: string;
  author_id: string;
  body: string;
  created_at: string;
  updated_at?: string;
  is_edited?: boolean;
};

export type SubjectPostAttachment = {
  id: string;
  post_id: string;
  file_name: string;
  file_url: string;
  file_size_bytes: number | null;
  mime_type: string | null;
  created_at: string;
};

export type SubjectSubmission = {
  id: string;
  post_id: string;
  student_id: string;
  file_name: string;
  file_url: string;
  file_size_bytes: number | null;
  mime_type: string | null;
  notes: string | null;
  marks_awarded?: number | null;
  faculty_feedback?: string | null;
  graded_at?: string | null;
  graded_by?: string | null;
  submitted_at: string;
};

export type SubjectModerationAction = 'thread_edited' | 'thread_deleted' | 'message_edited' | 'message_deleted' | 'submission_unsubmitted';

export type SubjectModerationLog = {
  id: string;
  subject_id: string;
  actor_id: string;
  action_type: SubjectModerationAction;
  thread_title: string;
  previous_content: string;
  next_content: string | null;
  created_at: string;
};

export type ClassroomType = 'classroom' | 'lab' | 'class_and_lab';

export type Classroom = {
  id: string;
  room_code: string;
  name: string;
  room_type: ClassroomType;
  capacity: number;
  building: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type TimetableSlotType = 'lecture' | 'lunch_break' | 'empty_slot';

export type TimetableEntry = {
  id: string;
  course_id: string;
  semester: number;
  faculty_id: string | null;
  subject_id: string | null;
  subject_name: string;
  classroom_id: string | null;
  day_of_week: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  period_label: string;
  slot_type?: TimetableSlotType;
  lecture_type?: 'theory' | 'lab' | null;
  start_time: string;
  end_time: string;
  notes: string | null;
  updated_by?: string | null;
  is_edited?: boolean;
  last_edit_summary?: string | null;
  created_at: string;
  updated_at: string;
};

export type StudentReport = {
  id: string;
  reporter_id: string;
  student_id: string;
  subject_id: string | null;
  reason: string;
  details: string | null;
  status: 'pending' | 'reviewed' | 'dismissed' | 'action_taken';
  action_notes: string | null;
  created_at: string;
  updated_at: string;
};

export type Database = {
  public: {
    Tables: {
      departments: Table<Department>;
      courses: Table<Course>;
      profiles: Table<Profile>;
      role_requests: Table<RoleRequest,
        Pick<RoleRequest, 'user_id' | 'requested_role' | 'staff_id' | 'designation' | 'department_id'> & { scope_details?: string | null },
        Pick<RoleRequest, 'status'>>;
      categories: Table<Category>;
      announcements: Table<Announcement>;
      announcement_versions: Table<Version>;
      announcement_attachments: Table<Attachment>;
      saved_deadlines: Table<{ user_id: string; announcement_id: string; created_at: string }>;
      student_queries: Table<StudentQuery>;
      subjects: Table<Subject, Pick<Subject, 'code' | 'title' | 'course_id' | 'year' | 'semester' | 'faculty_id'> & Partial<SubjectCredits>>;
      subject_assessment_configs: Table<AssessmentConfig>;
      subject_isa_slots: Table<IsaSlot>;
      subject_isa_subdivisions: Table<IsaPart>;
      student_marks: Table<StudentMark>;
      subject_enrollments: Table<SubjectEnrollment>;
      subject_posts: Table<SubjectPost>;
      subject_post_attachments: Table<SubjectPostAttachment>;
      subject_threads: Table<SubjectThread>;
      subject_messages: Table<SubjectMessage>;
      subject_submissions: Table<SubjectSubmission>;
      subject_moderation_logs: Table<SubjectModerationLog>;
      timetable_entries: Table<TimetableEntry>;
      classrooms: Table<Classroom>;
      student_reports: Table<StudentReport>;
    };
    Views: Record<never, never>;
    Functions: {
      increment_view: { Args: { p_announcement_id: string }; Returns: undefined };
      join_subject_by_code: { Args: { p_join_code: string }; Returns: string };
      regenerate_subject_join_code: { Args: { p_subject_id: string }; Returns: string };
      save_subject_assessment: {
        Args: { p_subject_id: string; p_track: AssessmentTrack; p_revision: number; p_sea: number;
          p_isa: number; p_rule: AssessmentRule; p_best_k: number; p_slots: AssessmentSlotInput[] };
        Returns: undefined;
      };
      save_subject_mark: {
        Args: { p_config_id: string; p_revision: number; p_student_id: string;
          p_subdivision_id: string | null; p_score: number | null };
        Returns: undefined;
      };
      save_subject_marks: {
        Args: { p_subject_id: string; p_entries: {
          config_id: string; revision: number; student_id: string;
          subdivision_id: string | null; score: number | null;
        }[] };
        Returns: undefined;
      };
    };
    Enums: { user_role: UserRole };
    CompositeTypes: Record<never, never>;
  };
};

export type Category = { id: string; name: string; slug: string; icon: string; color_hex: string; sort_order: number };
export type AnnouncementStatus = 'current' | 'updated' | 'expired' | 'archived';
export type QueryStatus = 'pending' | 'in_review' | 'resolved';
export type Audience = Pick<Profile, 'department_id' | 'course_id' | 'year' | 'semester'>;
export type Announcement = Audience & {
  id: string; title: string; body: string; category_id: string; publisher_id: string;
  updated_by?: string | null;
  event_date: string | null; event_end_date?: string | null; event_time: string | null; location: string | null;
  deadline_at: string | null; expires_at: string | null; status: AnnouncementStatus;
  authority_level: number; version_number: number;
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
