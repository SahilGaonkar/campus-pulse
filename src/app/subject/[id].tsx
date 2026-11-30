import type * as DocumentPicker from 'expo-document-picker';
import { useLocalSearchParams } from 'expo-router';
import { AlertTriangle, Copy, Edit2, FileText, Paperclip, RefreshCw, Trash2, Upload, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Platform, StyleSheet, Text, View } from 'react-native';

import { styles as cardStyles } from '../../components/announcements/AnnouncementCard';
import { AttachmentList } from '../../components/announcements/AttachmentList';
import { ConflictAlertBanner } from '../../components/announcements/ConflictAlertBanner';
import { ClassroomCredits, ClassroomModal, parseCredits, type CreditDraft } from '../../components/subjects/ClassroomCredits';
import { SubjectMarks } from '../../components/subjects/SubjectMarks';
import { BouncyPressable } from '../../components/ui/BouncyPressable';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Tabs } from '../../components/ui/Tabs';
import { Toast } from '../../components/ui/Content';
import { DatePickerField, TimePickerField } from '../../components/ui/DateTimePickerField';
import { CountdownTimer } from '../../components/ui/CountdownTimer';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import {
  allRows,
  campusDay,
  campusTime,
  catalog,
  copyToClipboard,
  directory,
  errorMessage,
  noticeList,
  rows,
  subjectPostsList,
  useCampusData,
  yearLabel,
} from '../../lib/campus';
import { findConflictsForDraft, toScheduleItems } from '../../lib/conflictDetector';
import type {
  SubjectModerationLog,
  SubjectPost,
  SubjectPostAttachment,
  SubjectPostType,
  SubjectSubmission,
} from '../../lib/database.types';
import { formatFileSize, pickDocuments, readAssetBytes } from '../../lib/fileUpload';
import { supabase } from '../../lib/supabase';
import { canPublish, useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

const live = [
  'subjects',
  'subject_posts',
  'subject_post_attachments',
  'subject_threads',
  'subject_messages',
  'subject_enrollments',
  'subject_submissions',
  'subject_moderation_logs',
] as const;

type SubjectWorkspaceTab =
  | 'all'
  | 'discussions'
  | 'marks'
  | 'assignment'
  | 'syllabus'
  | 'exam'
  | 'submissions'
  | 'students'
  | 'history'
  | 'audit';

const postTypes: { value: SubjectPostType; label: string }[] = [
  { value: 'announcement', label: 'Announcement' },
  { value: 'assignment', label: 'Assignment' },
  { value: 'syllabus', label: 'Syllabus' },
  { value: 'exam', label: 'Exam Notice' },
];
const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

function confirmAction(title: string, message: string, onConfirm: () => void) {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }
  } else {
    Alert.alert(title, message, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: onConfirm },
    ]);
  }
}

export default function SubjectHub() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { profile } = useAuth();
  const [tab, setTab] = useState<SubjectWorkspaceTab>('all');
  const [creditDraft, setCreditDraft] = useState<CreditDraft | null>(null);
  const [creditSaving, setCreditSaving] = useState(false);
  const [creditError, setCreditError] = useState('');
  const [toast, setToast] = useState('');
  const [error, setError] = useState('');
  const [postError, setPostError] = useState('');
  const [postAttachmentError, setPostAttachmentError] = useState('');
  const [validatePost, setValidatePost] = useState(false);
  const [deadlineError, setDeadlineError] = useState<{ postId: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Composer state for Faculty
  const [showComposer, setShowComposer] = useState(false);
  const [postType, setPostType] = useState<SubjectPostType>('announcement');
  const [postTitle, setPostTitle] = useState('');
  const [postBody, setPostBody] = useState('');
  const [postMaxMarks, setPostMaxMarks] = useState('100');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [location, setLocation] = useState('');
  const [deadlineDate, setDeadlineDate] = useState('');
  const [deadlineTime, setDeadlineTime] = useState('23:59');
  const [pendingAttachments, setPendingAttachments] = useState<DocumentPicker.DocumentPickerAsset[]>([]);
  const [confirmConflict, setConfirmConflict] = useState(false);
  const [assignmentAudienceMode, setAssignmentAudienceMode] = useState<'all' | 'custom'>('all');
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);

  // Assignment submission status filter ('all' | 'submitted' | 'unsubmitted')
  const [selectedAssignmentId, setSelectedAssignmentId] = useState('');
  const [auditFilter, setAuditFilter] = useState<'all' | 'unsubmitted' | 'edited' | 'deleted'>('all');
  const [assignmentSubmissionFilter, setAssignmentSubmissionFilter] = useState<'all' | 'submitted' | 'unsubmitted'>('all');

  // Grading & Private Feedback state for Faculty (Separated)
  const [gradingSubmissionId, setGradingSubmissionId] = useState<string | null>(null);
  const [gradingMarks, setGradingMarks] = useState('');
  const [commentingSubmissionId, setCommentingSubmissionId] = useState<string | null>(null);
  const [privateComment, setPrivateComment] = useState('');

  // Edit Announcement / Post state for Faculty
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [editPostTitle, setEditPostTitle] = useState('');
  const [editPostBody, setEditPostBody] = useState('');
  const [editPostLocation, setEditPostLocation] = useState('');
  const [editPostEventDate, setEditPostEventDate] = useState('');
  const [editPostEventTime, setEditPostEventTime] = useState('');
  const [editPostMaxMarks, setEditPostMaxMarks] = useState('');

  // Edit/Extend deadline state
  const [editingDeadlinePostId, setEditingDeadlinePostId] = useState<string | null>(null);
  const [editDeadlineDate, setEditDeadlineDate] = useState('');
  const [editDeadlineTime, setEditDeadlineTime] = useState('23:59');

  // Discussions state
  const [threadTitle, setThreadTitle] = useState('');
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [editingThreadId, setEditingThreadId] = useState<string | null>(null);
  const [editThreadTitle, setEditThreadTitle] = useState('');
  const [editingMessageId, setEditingMessageId] = useState<string | null>(null);
  const [editMessageBody, setEditMessageBody] = useState('');

  // Report student state for Faculty
  const [reportingStudentId, setReportingStudentId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');
  const [reportDetails, setReportDetails] = useState('');

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 3500);
    return () => clearTimeout(timer);
  }, [toast]);

  const load = useCallback(async (signal: AbortSignal) => {
    if (!id) return null;
    const [
      subjectRes,
      posts,
      threads,
      enrollments,
      moderationLogs,
      reference,
      people,
      allNotices,
      allSubjectPosts,
    ] = await Promise.all([
      supabase.from('subjects').select('*').eq('id', id).abortSignal(signal).single(),
      allRows((from, to) => supabase.from('subject_posts').select('*').eq('subject_id', id)
        .order('created_at', { ascending: false }).order('id').range(from, to).abortSignal(signal)),
      allRows((from, to) => supabase.from('subject_threads').select('*').eq('subject_id', id)
        .order('updated_at', { ascending: false }).order('id').range(from, to).abortSignal(signal)),
      allRows((from, to) => supabase.from('subject_enrollments').select('*').eq('subject_id', id)
        .order('joined_at', { ascending: true }).range(from, to).abortSignal(signal)),
      allRows((from, to) => supabase.from('subject_moderation_logs').select('*').eq('subject_id', id)
        .order('created_at', { ascending: false }).order('id').range(from, to).abortSignal(signal)),
      catalog(signal),
      directory(signal),
      noticeList(signal),
      subjectPostsList(signal),
    ]);

    const threadIds = threads.map((t) => t.id);
    const postIds = posts.map((p) => p.id);

    const [messages, submissions, attachments] = await Promise.all([
      threadIds.length
        ? allRows((from, to) => supabase.from('subject_messages').select('*').in('thread_id', threadIds)
            .order('created_at', { ascending: true }).order('id').range(from, to).abortSignal(signal))
        : Promise.resolve([]),
      postIds.length
        ? allRows((from, to) => supabase.from('subject_submissions').select('*').in('post_id', postIds)
            .order('submitted_at', { ascending: false }).order('id').range(from, to).abortSignal(signal))
        : Promise.resolve([]),
      postIds.length
        ? allRows((from, to) => supabase.from('subject_post_attachments').select('*').in('post_id', postIds)
            .order('created_at', { ascending: true }).order('id').range(from, to).abortSignal(signal))
        : Promise.resolve([]),
    ]);

    return {
      subject: rows(subjectRes),
      posts,
      threads,
      messages,
      submissions,
      attachments,
      enrollments,
      moderationLogs: (moderationLogs as SubjectModerationLog[]) ?? [],
      ...reference,
      people,
      allNotices,
      allSubjectPosts,
    };
  }, [id]);

  const { data, loading, error: loadError, refresh } = useCampusData(load, live);

  const subject = data?.subject;
  const isOwner = Boolean(
    profile && subject && (profile.role === 'admin' || (canPublish(profile) && subject.faculty_id === profile.id)),
  );
  const peopleMap = new Map(data?.people.map((p) => [p.id, p.full_name]) ?? []);
  const personProfilesMap = new Map(data?.people.map((p) => [p.id, p]) ?? []);
  const courseName = subject ? (data?.courses.find((c) => c.id === subject.course_id)?.name ?? 'Course') : '';

  const schedulePool = subject && data
    ? toScheduleItems(data.allNotices, data.allSubjectPosts, [subject])
    : [];
  const draftConflicts = subject && eventDate
    ? findConflictsForDraft(
        {
          event_date: eventDate,
          event_time: eventTime || null,
          course_id: subject.course_id,
          year: subject.year,
          semester: subject.semester,
        },
        schedulePool,
      )
    : [];

  const assignmentPosts = data?.posts.filter((p) => p.post_type === 'assignment') ?? [];
  const selectedAssignment = assignmentPosts.find((post) => post.id === selectedAssignmentId) ?? assignmentPosts[0];
  const visibleModerationLogs = (data?.moderationLogs ?? []).filter((log) =>
    auditFilter === 'all' || log.action_type.endsWith('_' + auditFilter),
  );
  const syllabusPosts = data?.posts.filter((p) => p.post_type === 'syllabus') ?? [];
  const examPosts = data?.posts.filter((p) => p.post_type === 'exam') ?? [];

  async function handleSaveCredits() {
    if (!subject || !isOwner || !creditDraft || creditSaving) return;
    const credits = parseCredits(creditDraft);
    if (!credits) return;
    setCreditSaving(true);
    setCreditError('');
    try {
      rows(await supabase.from('subjects').update(credits).eq('id', subject.id).select('id').single());
      setCreditDraft(null);
      refresh();
    } catch (failure) {
      setCreditError(errorMessage(failure));
    } finally {
      setCreditSaving(false);
    }
  }

  async function handleCopyCode() {
    if (!subject) return;
    try {
      await copyToClipboard(subject.join_code);
      setToast('Code copied!');
    } catch {
      setError('Could not copy join code.');
    }
  }

  async function handleRegenerateCode() {
    if (!subject || !isOwner || busy) return;
    setBusy(true);
    setError('');
    try {
      const { data: nextCode, error: rpcError } = await supabase.rpc('regenerate_subject_join_code', {
        p_subject_id: subject.id,
      });
      if (rpcError) throw rpcError;
      setToast(`New join code: ${nextCode}`);
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handlePickPostAttachments() {
    if (busy) return;
    setPostAttachmentError('');
    try {
      const picked = await pickDocuments({ multiple: true });
      if (!picked.length) return;
      if (picked.some((a) => (a.size ?? 0) > MAX_UPLOAD_BYTES)) {
        setPostAttachmentError('Choose files that are 20 MB or smaller.');
        return;
      }
      setPendingAttachments((prev) => [...prev, ...picked]);
    } catch (failure) {
      setPostAttachmentError(errorMessage(failure, 'Could not open the file picker. Please try again.'));
    }
  }

  function handleRemovePendingAttachment(index: number) {
    setPendingAttachments((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleCreatePost() {
    if (!subject || !profile || !isOwner || busy) return;
    setPostError('');
    setValidatePost(true);
    if (!postTitle.trim() || !postBody.trim()) return;
    if (draftConflicts.length > 0 && !confirmConflict) {
      setConfirmConflict(true);
      setPostError('Review the overlapping notices before confirming publication.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const deadlineAt = deadlineDate
        ? new Date(`${deadlineDate}T${deadlineTime || '23:59'}:00+05:30`).toISOString()
        : null;

      const targetStudents =
        postType === 'assignment' && assignmentAudienceMode === 'custom' && selectedStudentIds.length > 0
          ? selectedStudentIds
          : null;

      const { data: createdPost, error: insertError } = await supabase
        .from('subject_posts')
        .insert({
          subject_id: subject.id,
          author_id: profile.id,
          post_type: postType,
          title: postTitle.trim(),
          body: postBody.trim(),
          event_date: eventDate || null,
          event_time: eventTime || null,
          location: location.trim() || null,
          deadline_at: deadlineAt,
          max_marks: postType === 'assignment' && postMaxMarks ? Number(postMaxMarks) : null,
          target_student_ids: targetStudents,
        })
        .select('*')
        .single();

      if (insertError) throw insertError;

      // Upload attachments if any
      if (pendingAttachments.length > 0 && createdPost) {
        const bucket = supabase.storage.from('subject-attachments');
        for (const asset of pendingAttachments) {
          const { data: buffer, byteLength, mimeType, safeName } = await readAssetBytes(asset);
          if (byteLength > MAX_UPLOAD_BYTES) {
            throw new Error(`${asset.name} exceeds 20 MB.`);
          }
          const storagePath = `${subject.id}/${createdPost.id}/${Date.now()}-${safeName}`;
          const uploadRes = await bucket.upload(storagePath, buffer, {
            contentType: mimeType,
            upsert: true,
          });
          if (uploadRes.error) throw uploadRes.error;

          const fileUrl = bucket.getPublicUrl(storagePath).data.publicUrl;
          await supabase.from('subject_post_attachments').insert({
            post_id: createdPost.id,
            file_name: asset.name,
            file_url: fileUrl,
            file_size_bytes: byteLength,
            mime_type: mimeType,
          });
        }
      }

      setPostTitle('');
      setPostBody('');
      setPostMaxMarks('100');
      setEventDate('');
      setEventTime('');
      setLocation('');
      setDeadlineDate('');
      setDeadlineTime('23:59');
      setPendingAttachments([]);
      setAssignmentAudienceMode('all');
      setSelectedStudentIds([]);
      setConfirmConflict(false);
      setShowComposer(false);
      setValidatePost(false);
      setPostAttachmentError('');
      setToast('Published to classroom and synced to student calendars!');
      refresh();
    } catch (failure) {
      setPostError(errorMessage(failure, 'Could not publish the classroom post. Check your classroom posts before trying again.'));
    } finally {
      setBusy(false);
    }
  }

  async function handleGradeSubmission(submission: SubjectSubmission, assign: SubjectPost) {
    if (!isOwner || busy) return;
    const max = assign.max_marks || 100;
    const marksNum = Number(gradingMarks.trim());
    if (isNaN(marksNum) || marksNum < 0 || marksNum > max) {
      setError(`Please enter valid marks between 0 and ${max}.`);
      return;
    }

    setBusy(true);
    setError('');
    try {
      const { error: gradeError } = await supabase
        .from('subject_submissions')
        .update({
          marks_awarded: marksNum,
          graded_at: new Date().toISOString(),
          graded_by: profile?.id ?? null,
        })
        .eq('id', submission.id);

      if (gradeError) throw gradeError;
      setToast('Marks awarded saved!');
      setGradingSubmissionId(null);
      setGradingMarks('');
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePrivateComment(submission: SubjectSubmission) {
    if (!isOwner || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error: commentError } = await supabase
        .from('subject_submissions')
        .update({
          faculty_feedback: privateComment.trim() || null,
        })
        .eq('id', submission.id);

      if (commentError) throw commentError;
      setToast('Private comment sent to student!');
      setCommentingSubmissionId(null);
      setPrivateComment('');
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEditPost(post: SubjectPost) {
    if (!isOwner || busy) return;
    if (!editPostTitle.trim() || !editPostBody.trim()) {
      setError('Title and Details cannot be empty.');
      return;
    }

    setBusy(true);
    setError('');
    try {
      const changes: string[] = [];
      if (editPostTitle.trim() !== post.title) {
        changes.push(`Title changed from "${post.title}" to "${editPostTitle.trim()}"`);
      }
      if (editPostBody.trim() !== post.body) {
        changes.push('Details / content revised');
      }
      if ((editPostLocation.trim() || null) !== post.location) {
        changes.push(`Location changed: ${post.location || 'None'} → ${editPostLocation.trim() || 'None'}`);
      }
      if (post.post_type === 'assignment') {
        const nextMarks = editPostMaxMarks.trim() ? Number(editPostMaxMarks.trim()) : null;
        if (nextMarks !== post.max_marks) {
          changes.push(`Max Marks updated: ${post.max_marks ?? 'None'} → ${nextMarks ?? 'None'}`);
        }
      }
      if ((editPostEventDate || null) !== post.event_date || (editPostEventTime || null) !== post.event_time) {
        changes.push(`Event schedule updated: ${editPostEventDate || 'None'} ${editPostEventTime || ''}`.trim());
      }

      const changeSummary = changes.length > 0 ? changes.join('; ') : 'Content updated by instructor';

      const { error: updateError } = await supabase
        .from('subject_posts')
        .update({
          title: editPostTitle.trim(),
          body: editPostBody.trim(),
          location: editPostLocation.trim() || null,
          event_date: editPostEventDate || null,
          event_time: editPostEventTime || null,
          max_marks: post.post_type === 'assignment' && editPostMaxMarks.trim() ? Number(editPostMaxMarks.trim()) : post.max_marks,
          is_edited: true,
          last_change_summary: changeSummary,
          updated_at: new Date().toISOString(),
        })
        .eq('id', post.id);

      if (updateError) throw updateError;
      setEditingPostId(null);
      setToast(`Updated: ${changeSummary.split('; ')[0]}`);
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveDeadline(post: SubjectPost, clear = false) {
    if (!isOwner || busy) return;
    setBusy(true);
    setDeadlineError(null);
    try {
      const nextDeadline = clear || !editDeadlineDate
        ? null
        : new Date(`${editDeadlineDate}T${editDeadlineTime || '23:59'}:00+05:30`).toISOString();
      const { error: updateError } = await supabase
        .from('subject_posts')
        .update({ deadline_at: nextDeadline })
        .eq('id', post.id);
      if (updateError) throw updateError;
      setEditingDeadlinePostId(null);
      setToast(clear ? 'Deadline removed.' : 'Deadline updated and synced to calendars!');
      refresh();
    } catch (failure) {
      setDeadlineError({
        postId: post.id,
        message: errorMessage(failure, clear ? 'Could not remove the deadline. Please try again.' : 'Could not save the deadline. Please try again.'),
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleUploadSubmission(post: SubjectPost) {
    if (!profile || busy) return;
    if (post.deadline_at && Date.now() > new Date(post.deadline_at).getTime()) {
      setError('Deadline passed — submissions/uploads are closed.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const picked = await pickDocuments({ multiple: false });
      if (!picked.length) return;
      const asset = picked[0];
      if ((asset.size ?? 0) > MAX_UPLOAD_BYTES) {
        throw new Error('Submission file must be 20 MB or smaller.');
      }

      const { data: buffer, byteLength, mimeType, safeName } = await readAssetBytes(asset);
      if (byteLength > MAX_UPLOAD_BYTES) {
        throw new Error('Submission file must be 20 MB or smaller.');
      }

      const path = `${post.id}/${profile.id}/${Date.now()}-${safeName}`;
      const bucket = supabase.storage.from('subject-submissions');
      const upload = await bucket.upload(path, buffer, {
        contentType: mimeType,
        upsert: true,
      });
      if (upload.error) throw upload.error;

      const fileUrl = bucket.getPublicUrl(path).data.publicUrl;
      const { error: subError } = await supabase.from('subject_submissions').insert({
        post_id: post.id,
        student_id: profile.id,
        file_name: asset.name,
        file_url: fileUrl,
        file_size_bytes: byteLength,
        mime_type: mimeType,
      });
      if (subError) throw subError;
      setToast('Submission uploaded!');
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleUnsubmit(submission: { id: string; file_name: string; file_url: string }) {
    if (busy) return;
    confirmAction(
      'Unsubmit Assignment',
      `Are you sure you want to unsubmit "${submission.file_name}"? A record of this withdrawal will be sent to the instructor.`,
      async () => {
        setBusy(true);
        setError('');
        try {
          const { error: delError } = await supabase
            .from('subject_submissions')
            .delete()
            .eq('id', submission.id);
          if (delError) throw delError;

          // Attempt deleting from storage if URL matches
          try {
            const urlParts = submission.file_url.split('/subject-submissions/');
            if (urlParts.length > 1) {
              const storagePath = decodeURIComponent(urlParts[1].split('?')[0]);
              await supabase.storage.from('subject-submissions').remove([storagePath]);
            }
          } catch {
            // Non-critical if storage cleanup fails
          }

          setToast('Submission withdrawn. Notification logged for teacher.');
          refresh();
        } catch (failure) {
          setError(errorMessage(failure));
        } finally {
          setBusy(false);
        }
      },
    );
  }

  async function handleCreateThread() {
    if (!subject || !profile || !threadTitle.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error: insertError } = await supabase.from('subject_threads').insert({
        subject_id: subject.id,
        author_id: profile.id,
        title: threadTitle.trim(),
      });
      if (insertError) throw insertError;
      setThreadTitle('');
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEditThread(threadId: string) {
    if (!editThreadTitle.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error: updateError } = await supabase
        .from('subject_threads')
        .update({
          title: editThreadTitle.trim(),
          is_edited: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', threadId);
      if (updateError) throw updateError;
      setEditingThreadId(null);
      setToast('Discussion updated.');
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function handleDeleteThread(threadId: string) {
    if (busy) return;
    confirmAction('Delete Discussion', 'Are you sure you want to delete this discussion and all its replies?', async () => {
      setBusy(true);
      setError('');
      try {
        const { error: delError } = await supabase.from('subject_threads').delete().eq('id', threadId);
        if (delError) throw delError;
        setToast('Discussion deleted.');
        refresh();
      } catch (failure) {
        setError(errorMessage(failure));
      } finally {
        setBusy(false);
      }
    });
  }

  async function handlePostMessage(threadId: string) {
    const body = (replyDrafts[threadId] ?? '').trim();
    if (!profile || !body || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error: insertError } = await supabase.from('subject_messages').insert({
        thread_id: threadId,
        author_id: profile.id,
        body,
      });
      if (insertError) throw insertError;
      setReplyDrafts((prev) => ({ ...prev, [threadId]: '' }));
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEditMessage(messageId: string) {
    if (!editMessageBody.trim() || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error: updateError } = await supabase
        .from('subject_messages')
        .update({
          body: editMessageBody.trim(),
          is_edited: true,
          updated_at: new Date().toISOString(),
        })
        .eq('id', messageId);
      if (updateError) throw updateError;
      setEditingMessageId(null);
      setToast('Reply updated.');
      refresh();
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  function handleDeleteMessage(messageId: string) {
    if (busy) return;
    confirmAction('Delete Reply', 'Are you sure you want to delete this reply?', async () => {
      setBusy(true);
      setError('');
      try {
        const { error: delError } = await supabase.from('subject_messages').delete().eq('id', messageId);
        if (delError) throw delError;
        setToast('Reply deleted.');
        refresh();
      } catch (failure) {
        setError(errorMessage(failure));
      } finally {
        setBusy(false);
      }
    });
  }

  function renderPostCard(post: SubjectPost) {
    const deadlinePassed = Boolean(post.deadline_at && Date.now() > new Date(post.deadline_at).getTime());
    const postSubmissions = (data?.submissions ?? []).filter((s) => s.post_id === post.id);
    const postAttachments = (data?.attachments ?? []).filter((a) => a.post_id === post.id);
    const isEditingDeadline = editingDeadlinePostId === post.id;
    const isEditingThisPost = editingPostId === post.id;

    return (
      <View key={post.id} style={formStyles.panel}>
        <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={cardStyles.pill}>{post.post_type.toUpperCase()}</Text>
            {post.is_edited ? (
              <Text style={[cardStyles.pill, { backgroundColor: statusColors.updated.background, color: statusColors.updated.text, fontWeight: '700' }]}>
                EDITED
              </Text>
            ) : null}
            <Text style={cardStyles.meta}>{new Date(post.created_at).toLocaleDateString()}</Text>
          </View>
          {post.deadline_at ? (
            <CountdownTimer
              deadlineAt={post.deadline_at}
              compact
            />
          ) : null}
        </View>

        <Text style={formStyles.subheading}>{post.title}</Text>
        <Text style={formStyles.body}>{post.body}</Text>

        {(post.event_date || post.event_time || post.location || post.deadline_at || post.max_marks) ? (
          <View style={cardStyles.line}>
            {post.max_marks ? (
              <Text style={[cardStyles.pill, { backgroundColor: colors.pastelMint, color: colors.inkPrimary, fontWeight: '700' }]}>
                Max Marks: {post.max_marks}
              </Text>
            ) : null}
            {post.event_date ? <Text style={cardStyles.pill}>{post.event_date}</Text> : null}
            {post.event_time ? <Text style={cardStyles.pill}>{post.event_time}</Text> : null}
            {post.location ? <Text style={cardStyles.pill}>{post.location}</Text> : null}
            {post.deadline_at ? (
              <Text style={cardStyles.pill}>Due {new Date(post.deadline_at).toLocaleString()}</Text>
            ) : null}
          </View>
        ) : null}

        {/* Published Attachments */}
        {postAttachments.length > 0 ? (
          <View style={{ marginTop: spacing.xs }}>
            <AttachmentList attachments={postAttachments} title="Attached Resources" />
          </View>
        ) : null}

        {post.deadline_at && deadlinePassed ? (
          <View style={styles.closedBanner}>
            <Text style={styles.closedText}>Deadline passed — submissions/uploads are closed</Text>
          </View>
        ) : null}

        {/* Faculty Post Edit / Deadline Management */}
        {isOwner ? (
          <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
            <View style={[cardStyles.line, { gap: spacing.sm }]}>
              <BouncyPressable
                onPress={() => {
                  if (isEditingThisPost) {
                    setEditingPostId(null);
                  } else {
                    setEditingPostId(post.id);
                    setEditPostTitle(post.title);
                    setEditPostBody(post.body);
                    setEditPostLocation(post.location || '');
                    setEditPostEventDate(post.event_date || '');
                    setEditPostEventTime(post.event_time || '');
                    setEditPostMaxMarks(post.max_marks ? String(post.max_marks) : '');
                  }
                }}
              >
                <Text style={formStyles.link}>{isEditingThisPost ? 'Cancel Post Edit' : 'Edit Post & Content'}</Text>
              </BouncyPressable>

              <BouncyPressable
                onPress={() => {
                  if (isEditingDeadline) {
                    setEditingDeadlinePostId(null);
                  } else {
                    setEditingDeadlinePostId(post.id);
                    setEditDeadlineDate(post.deadline_at ? campusDay(post.deadline_at) : '');
                    setEditDeadlineTime(post.deadline_at ? campusTime(post.deadline_at) : '23:59');
                  }
                }}
              >
                <Text style={formStyles.link}>{isEditingDeadline ? 'Cancel Deadline Edit' : 'Edit / Extend Deadline'}</Text>
              </BouncyPressable>
            </View>

            {/* In-place Post Content Editor for Faculty */}
            {isEditingThisPost ? (
              <View style={styles.editBox}>
                <Text style={[formStyles.label, { color: colors.inkPrimary }]}>Edit {post.post_type.toUpperCase()} Details</Text>
                <Field label="Title *" value={editPostTitle} onChangeText={setEditPostTitle} maxLength={200} editable={!busy} />
                <Field label="Details / Body *" value={editPostBody} onChangeText={setEditPostBody} multiline maxLength={20000} editable={!busy} />
                <Field label="Room / Location (optional)" value={editPostLocation} onChangeText={setEditPostLocation} maxLength={160} editable={!busy} />
                {post.post_type === 'assignment' ? (
                  <Field
                    label="Maximum Marks / Total Score (optional)"
                    value={editPostMaxMarks}
                    onChangeText={setEditPostMaxMarks}
                    keyboardType="numeric"
                    maxLength={6}
                    editable={!busy}
                  />
                ) : null}
                <View style={[cardStyles.line, { gap: spacing.xs, marginTop: 4 }]}>
                  <Submit label={busy ? 'Saving...' : 'Save & Broadcast Changes'} disabled={busy || !editPostTitle.trim() || !editPostBody.trim()} onPress={() => void handleSaveEditPost(post)} />
                  <BouncyPressable onPress={() => setEditingPostId(null)} style={styles.smallActionBtn}>
                    <Text style={cardStyles.meta}>Cancel</Text>
                  </BouncyPressable>
                </View>
              </View>
            ) : null}

            {isEditingDeadline ? (
              <View style={styles.editBox}>
                <DatePickerField label="New Deadline Date" value={editDeadlineDate} onChange={setEditDeadlineDate} />
                {editDeadlineDate ? (
                  <TimePickerField label="New Deadline Time" value={editDeadlineTime} onChange={setEditDeadlineTime} allowClear={false} />
                ) : null}
                <View style={cardStyles.line}>
                  <Submit label="Save Deadline" disabled={busy || !editDeadlineDate} onPress={() => void handleSaveDeadline(post, false)} />
                  {post.deadline_at ? (
                    <Submit label="Remove Deadline" disabled={busy} onPress={() => void handleSaveDeadline(post, true)} />
                  ) : null}
                </View>
                {deadlineError?.postId === post.id ? <FormMessage error message={deadlineError.message} /> : null}
              </View>
            ) : null}
          </View>
        ) : null}

        {!isOwner && (post.post_type === 'assignment' || post.deadline_at) ? (
          <View style={{ gap: spacing.xs }}>
            <BouncyPressable
              disabled={busy || deadlinePassed}
              onPress={() => void handleUploadSubmission(post)}
              {...{ dataSet: { themeButton: 'primary' } }}
              style={[styles.uploadBtn, (busy || deadlinePassed) && styles.uploadBtnDisabled]}
            >
              <Upload size={16} color={deadlinePassed ? colors.inkSecondary : colors.bgSurface} />
              <Text style={[styles.uploadBtnText, deadlinePassed && { color: colors.inkSecondary }]}>
                {deadlinePassed ? 'Submissions Closed' : 'Upload Submission'}
              </Text>
            </BouncyPressable>
          </View>
        ) : null}

        {postSubmissions.length > 0 && !isOwner ? (
          <View style={styles.submissionsBox}>
            <Text style={formStyles.label}>Your Submission</Text>
            {postSubmissions
              .filter((sub) => sub.student_id === profile?.id)
              .map((sub) => {
                const isGraded = sub.marks_awarded !== null && sub.marks_awarded !== undefined;
                return (
                  <View key={sub.id} style={{ gap: 6 }}>
                    <View style={styles.studentSubRow}>
                      <BouncyPressable
                        style={{ flex: 1 }}
                        onPress={() => void Linking.openURL(sub.file_url)}
                      >
                        <Text style={formStyles.link} numberOfLines={1}>
                          {sub.file_name}
                        </Text>
                        <Text style={cardStyles.meta}>
                          Submitted {new Date(sub.submitted_at).toLocaleString()}
                        </Text>
                      </BouncyPressable>
                      {!deadlinePassed ? (
                        <BouncyPressable
                          disabled={busy}
                          onPress={() => void handleUnsubmit(sub)}
                          style={styles.unsubmitBtn}
                        >
                          <Trash2 size={14} color={statusColors.expired.text} />
                          <Text style={[formStyles.link, { color: statusColors.expired.text, fontSize: 13 }]}>
                            Unsubmit
                          </Text>
                        </BouncyPressable>
                      ) : null}
                    </View>

                    {/* Student Grade Display & Private Faculty Feedback */}
                    <View style={{ marginTop: 4, gap: 4 }}>
                      {isGraded ? (
                        <View style={[styles.editBox, { backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.controlBorder }]}>
                          <View style={cardStyles.line}>
                            <Text style={[cardStyles.pill, { backgroundColor: colors.pastelMint, color: colors.inkPrimary, fontWeight: '700' }]}>
                              Marks Achieved: {sub.marks_awarded} / {post.max_marks || 100}
                            </Text>
                            {sub.graded_at ? (
                              <Text style={cardStyles.meta}>Graded {new Date(sub.graded_at).toLocaleDateString()}</Text>
                            ) : null}
                          </View>
                        </View>
                      ) : (
                        <Text style={[cardStyles.meta, { fontStyle: 'italic', color: colors.inkSecondary }]}>
                          Grading pending by instructor.
                        </Text>
                      )}

                      {sub.faculty_feedback ? (
                        <View style={{ backgroundColor: colors.bgSubtle, padding: 8, borderRadius: layout.controlRadius, borderWidth: 1, borderColor: colors.pastelLavender }}>
                          <Text style={[formStyles.label, { fontSize: 13, color: colors.inkPrimary }]}>Faculty Feedback (Private to you):</Text>
                          <Text style={formStyles.body}>{sub.faculty_feedback}</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                );
              })}
          </View>
        ) : null}
      </View>
    );
  }

  async function handleReportStudent() {
    if (!profile || !reportingStudentId || !reportReason.trim() || !subject || busy) return;
    setBusy(true);
    setError('');
    try {
      const { error: repError } = await supabase.from('student_reports').insert({
        reporter_id: profile.id,
        student_id: reportingStudentId,
        subject_id: subject.id,
        reason: reportReason.trim(),
        details: reportDetails.trim() || null,
        status: 'pending',
      });
      if (repError) throw repError;
      setToast('Student report submitted to System Administrator.');
      setReportingStudentId(null);
      setReportReason('');
      setReportDetails('');
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CampusScreen includeBottom wide title={subject?.title ?? 'Class'} backHref="/(tabs)/subjects">
      {toast ? <Toast message={toast} appearance="light" /> : null}
      {(error || loadError) ? <FormMessage error message={error || loadError} /> : null}
      {loading && !data ? <SkeletonCards /> : null}

      {subject && data ? <>
        <View style={formStyles.panel}>
          <Text style={cardStyles.meta}>{subject.code} · {courseName} · {yearLabel(subject.year)} · Semester {subject.semester}</Text>
          <Text style={formStyles.body}>Instructor: {peopleMap.get(subject.faculty_id) ?? 'Faculty'}</Text>
          {isOwner && <Option label="Classroom Settings" selected={Boolean(creditDraft)} onPress={() => {
            setCreditError('');
            setCreditDraft({ type: subject.course_type, theory: String(subject.theory_credits), lab: String(subject.lab_credits) });
          }} />}
          {isOwner && creditDraft && <ClassroomModal title="Classroom Settings" busy={creditSaving}
            onClose={() => setCreditDraft(null)}>
            <ClassroomCredits value={creditDraft} busy={creditSaving} onChange={setCreditDraft} />
            {creditError ? <FormMessage error message={creditError} /> : null}
            <Submit label={creditSaving ? 'Saving…' : 'Save Classroom Settings'}
              disabled={creditSaving || !parseCredits(creditDraft)} onPress={() => void handleSaveCredits()} />
          </ClassroomModal>}
          {isOwner ? (
            <View style={styles.codeBox}>
              <View>
                <Text style={cardStyles.meta}>JOIN CODE</Text>
                <Text style={styles.codeText}>{subject.join_code}</Text>
              </View>
              <View style={styles.codeActions}>
                <BouncyPressable onPress={() => void handleCopyCode()} style={styles.iconBtn}>
                  <Copy size={16} color={colors.brandPrimary} />
                  <Text style={formStyles.link}>Copy</Text>
                </BouncyPressable>
                <BouncyPressable onPress={() => void handleRegenerateCode()} style={styles.iconBtn}>
                  <RefreshCw size={16} color={colors.inkSecondary} />
                  <Text style={cardStyles.meta}>Regenerate</Text>
                </BouncyPressable>
              </View>
            </View>
          ) : null}
        </View>

        {/* Enhanced Workspace Navigation Tabs */}
        <Tabs<SubjectWorkspaceTab> label="Class sections" value={tab} onChange={setTab} appearance="light" tabs={[
          { value: 'all', label: 'Stream' },
          { value: 'assignment', label: 'Assignments' },
          { value: 'marks', label: 'Grades' },
          { value: 'discussions', label: 'Discussions' },
          { value: 'syllabus', label: 'Syllabus' },
          { value: 'exam', label: 'Exams' },
          { value: 'history', label: 'Tracking' },
          ...(isOwner ? [
            { value: 'students', label: 'People' },
            { value: 'submissions', label: 'Submissions' },
            { value: 'audit', label: 'Activity log' },
          ] as const : []),
        ]} />

        {tab === 'marks' && profile && <SubjectMarks key={`${subject.id}:${profile.id}`} subject={subject}
          canManage={isOwner} studentId={profile.id}
          roster={data.enrollments.map(({ student_id }) => ({
            id: student_id, name: peopleMap.get(student_id) ?? student_id,
            rollNumber: personProfilesMap.get(student_id)?.roll_number,
          }))} />}

        {/* Tab 1: All Stream (Combined view with Composer for Teacher) */}
        {tab === 'all' ? <>
          {isOwner ? (
            <View style={formStyles.panel}>
              <Submit
                label={showComposer ? 'Close Composer' : 'Publish to Classroom'}
                onPress={() => {
                  setShowComposer((prev) => !prev);
                  setConfirmConflict(false);
                }}
              />
              {showComposer ? (
                <View style={{ gap: spacing.sm }}>
                  <Options label="Post Type">
                    {postTypes.map((pt) => (
                      <Option key={pt.value} label={pt.label} selected={postType === pt.value} onPress={() => setPostType(pt.value)} />
                    ))}
                  </Options>
                  <Field label="Title" value={postTitle} onChangeText={setPostTitle} maxLength={200} editable={!busy}
                    error={validatePost && !postTitle.trim() ? 'Enter a title.' : undefined} />
                  <Field label="Details" value={postBody} onChangeText={setPostBody} multiline maxLength={20000} editable={!busy}
                    error={validatePost && !postBody.trim() ? 'Enter the post details.' : undefined} />
                  <DatePickerField label="Event Date (optional)" value={eventDate} onChange={(v) => { setEventDate(v); setConfirmConflict(false); }} />
                  <TimePickerField label="Event Time (optional)" value={eventTime} onChange={(v) => { setEventTime(v); setConfirmConflict(false); }} />
                  <Field label="Room / Location (optional)" value={location} onChangeText={setLocation} maxLength={160} editable={!busy} />
                  <DatePickerField label="Submission Deadline Date (optional)" value={deadlineDate} onChange={setDeadlineDate} />
                  {deadlineDate ? (
                    <TimePickerField label="Deadline Time" value={deadlineTime} onChange={setDeadlineTime} allowClear={false} />
                  ) : null}
                  {postType === 'assignment' ? (
                    <>
                      <Field
                        label="Maximum Marks / Total Score *"
                        placeholder="e.g. 50, 100"
                        value={postMaxMarks}
                        onChangeText={setPostMaxMarks}
                        keyboardType="numeric"
                        maxLength={6}
                        editable={!busy}
                      />

                      {/* Assignment Audience: Everyone vs Manually Selected Students */}
                      <Options label="Assign To">
                        <Option
                          label={`All Enrolled Students (${data.enrollments.length})`}
                          selected={assignmentAudienceMode === 'all'}
                          onPress={() => {
                            setAssignmentAudienceMode('all');
                            setSelectedStudentIds([]);
                          }}
                        />
                        <Option
                          label={`Manually Select Students (${selectedStudentIds.length})`}
                          selected={assignmentAudienceMode === 'custom'}
                          onPress={() => setAssignmentAudienceMode('custom')}
                        />
                      </Options>

                      {assignmentAudienceMode === 'custom' ? (
                        <View style={{ backgroundColor: colors.bgSurface, borderWidth: 1, borderColor: colors.controlBorder, borderRadius: layout.controlRadius, padding: spacing.sm, gap: spacing.xs }}>
                          <Text style={[formStyles.label, { fontSize: 13 }]}>Select Students for this Assignment:</Text>
                          {data.enrollments.length === 0 ? (
                            <Text style={[formStyles.body, { fontStyle: 'italic', color: colors.inkSecondary }]}>No students enrolled yet.</Text>
                          ) : (
                            data.enrollments.map((enr) => {
                              const studentName = peopleMap.get(enr.student_id) ?? enr.student_id;
                              const isSelected = selectedStudentIds.includes(enr.student_id);
                              return (
                                <BouncyPressable
                                  key={enr.student_id}
                                  onPress={() => {
                                    if (isSelected) {
                                      setSelectedStudentIds((prev) => prev.filter((id) => id !== enr.student_id));
                                    } else {
                                      setSelectedStudentIds((prev) => [...prev, enr.student_id]);
                                    }
                                  }}
                                  style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    justifyContent: 'space-between',
                                    paddingVertical: 6,
                                    paddingHorizontal: 8,
                                    borderRadius: 8,
                                    backgroundColor: isSelected ? colors.pastelLavender : 'transparent',
                                  }}
                                >
                                  <Text style={[formStyles.body, { fontWeight: isSelected ? '700' : '400', color: colors.inkPrimary }]}>
                                    {studentName}
                                  </Text>
                                  <Text style={[cardStyles.pill, isSelected ? { backgroundColor: colors.pillActiveBg, color: colors.onAction } : { backgroundColor: colors.bgSubtle, color: colors.inkSecondary }]}>
                                    {isSelected ? '✓ Assigned' : '+ Add'}
                                  </Text>
                                </BouncyPressable>
                              );
                            })
                          )}
                        </View>
                      ) : null}
                    </>
                  ) : null}

                  {/* Attachment selector */}
                  <View style={{ gap: spacing.xs }}>
                    <BouncyPressable
                      disabled={busy}
                      onPress={() => void handlePickPostAttachments()}
                      style={styles.attachmentPillBtn}
                    >
                      <Paperclip size={16} color={colors.inkPrimary} />
                      <Text style={formStyles.link}>Attach File (notes, syllabus, assignment PDF)</Text>
                    </BouncyPressable>
                    {postAttachmentError ? <FormMessage error message={postAttachmentError} /> : null}
                    {pendingAttachments.map((att, idx) => (
                      <View key={idx} style={styles.attachmentChip}>
                        <Paperclip size={14} color={colors.inkSecondary} />
                        <Text style={[formStyles.body, { flex: 1 }]} numberOfLines={1}>
                          {att.name} ({formatFileSize(att.size)})
                        </Text>
                        <BouncyPressable onPress={() => handleRemovePendingAttachment(idx)}>
                          <X size={16} color={colors.inkSecondary} />
                        </BouncyPressable>
                      </View>
                    ))}
                  </View>

                  {draftConflicts.length > 0 ? (
                    <ConflictAlertBanner
                      title="Batch-time conflict detected"
                      conflicts={[{
                        key: 'draft-conflict',
                        label: `${eventDate}${eventTime ? ' · ' + eventTime : ''} overlaps with existing schedule:`,
                        notices: draftConflicts,
                      }]}
                    />
                  ) : null}

                  {postError ? <FormMessage error message={postError} /> : null}
                  <Submit
                    label={busy ? 'Publishing…' : confirmConflict ? 'Confirm & Publish Anyway' : 'Publish to Classroom'}
                    disabled={busy}
                    onPress={() => void handleCreatePost()}
                  />
                </View>
              ) : null}
            </View>
          ) : null}

          {data.posts.length === 0 ? (
            <FormMessage message="No subject posts yet." />
          ) : null}

          {data.posts.map((post) => renderPostCard(post))}
        </> : null}

        {/* Tab 2: Filtered Assignments */}
        {tab === 'assignment' ? <>
          {assignmentPosts.length === 0 ? (
            <FormMessage message="No assignment notices posted for this classroom yet." />
          ) : null}
          {assignmentPosts.map((post) => renderPostCard(post))}
        </> : null}

        {/* Tab 3: Filtered Syllabus */}
        {tab === 'syllabus' ? <>
          {syllabusPosts.length === 0 ? (
            <FormMessage message="No syllabus or curriculum notes posted for this classroom yet." />
          ) : null}
          {syllabusPosts.map((post) => renderPostCard(post))}
        </> : null}

        {/* Tab 4: Filtered Exam Notices */}
        {tab === 'exam' ? <>
          {examPosts.length === 0 ? (
            <FormMessage message="No exam notices posted for this classroom yet." />
          ) : null}
          {examPosts.map((post) => renderPostCard(post))}
        </> : null}

        {/* Tab 5: Discussions */}
        {tab === 'discussions' ? <>
          <View style={formStyles.panel}>
            <Text style={formStyles.subheading}>Start a Discussion / Doubt</Text>
            <Field label="Topic / Question" value={threadTitle} onChangeText={setThreadTitle} maxLength={200} editable={!busy} />
            <Submit label="Post Thread" disabled={busy || !threadTitle.trim()} onPress={() => void handleCreateThread()} />
          </View>
          {data.threads.length === 0 ? <FormMessage message="No discussions yet. Start one above!" /> : null}
          {data.threads.map((thread) => {
            const threadMessages = data.messages.filter((m) => m.thread_id === thread.id);
            // ONLY the author who wrote can edit or delete
            const canManageThread = Boolean(profile && thread.author_id === profile.id);
            const isEditingThisThread = editingThreadId === thread.id;

            return (
              <View key={thread.id} style={formStyles.panel}>
                <View style={styles.headerRow}>
                  <Text style={[cardStyles.meta, { flex: 1 }]}>
                    Started by {peopleMap.get(thread.author_id) ?? 'Member'} · {new Date(thread.created_at).toLocaleString()}
                    {thread.is_edited ? ' (edited)' : ''}
                  </Text>
                  {canManageThread ? (
                    <View style={styles.actionRow}>
                      <BouncyPressable
                        onPress={() => {
                          if (isEditingThisThread) {
                            setEditingThreadId(null);
                          } else {
                            setEditingThreadId(thread.id);
                            setEditThreadTitle(thread.title);
                          }
                        }}
                        style={styles.smallActionBtn}
                      >
                        <Edit2 size={14} color={colors.brandPrimary} />
                        <Text style={formStyles.link}>{isEditingThisThread ? 'Cancel' : 'Edit'}</Text>
                      </BouncyPressable>
                      <BouncyPressable onPress={() => handleDeleteThread(thread.id)} style={styles.smallActionBtn}>
                        <Trash2 size={14} color={statusColors.expired.text} />
                        <Text style={[formStyles.link, { color: statusColors.expired.text }]}>Delete</Text>
                      </BouncyPressable>
                    </View>
                  ) : null}
                </View>

                {isEditingThisThread ? (
                  <View style={styles.editBox}>
                    <Field label="Edit Topic / Question" value={editThreadTitle} onChangeText={setEditThreadTitle} maxLength={200} editable={!busy} />
                    <View style={cardStyles.line}>
                      <Submit label="Save" disabled={busy || !editThreadTitle.trim()} onPress={() => void handleSaveEditThread(thread.id)} />
                      <Submit label="Cancel" disabled={busy} onPress={() => setEditingThreadId(null)} />
                    </View>
                  </View>
                ) : (
                  <Text style={formStyles.subheading}>{thread.title}</Text>
                )}

                {threadMessages.map((msg) => {
                  // ONLY the author who wrote can edit or delete
                  const canManageMsg = Boolean(profile && msg.author_id === profile.id);
                  const isEditingThisMsg = editingMessageId === msg.id;

                  return (
                    <View key={msg.id} style={styles.messageBubble}>
                      <View style={styles.headerRow}>
                        <Text style={[cardStyles.meta, { flex: 1 }]}>
                          {peopleMap.get(msg.author_id) ?? 'Member'} · {new Date(msg.created_at).toLocaleTimeString()}
                          {msg.is_edited ? ' (edited)' : ''}
                        </Text>
                        {canManageMsg ? (
                          <View style={styles.actionRow}>
                            <BouncyPressable
                              onPress={() => {
                                if (isEditingThisMsg) {
                                  setEditingMessageId(null);
                                } else {
                                  setEditingMessageId(msg.id);
                                  setEditMessageBody(msg.body);
                                }
                              }}
                              style={styles.smallActionBtn}
                            >
                              <Edit2 size={12} color={colors.brandPrimary} />
                            </BouncyPressable>
                            <BouncyPressable onPress={() => handleDeleteMessage(msg.id)} style={styles.smallActionBtn}>
                              <Trash2 size={12} color={statusColors.expired.text} />
                            </BouncyPressable>
                          </View>
                        ) : null}
                      </View>

                      {isEditingThisMsg ? (
                        <View style={{ gap: spacing.xs, marginTop: 4 }}>
                          <Field label="Edit reply" value={editMessageBody} onChangeText={setEditMessageBody} multiline maxLength={4000} editable={!busy} />
                          <View style={cardStyles.line}>
                            <Submit label="Save" disabled={busy || !editMessageBody.trim()} onPress={() => void handleSaveEditMessage(msg.id)} />
                            <Submit label="Cancel" disabled={busy} onPress={() => setEditingMessageId(null)} />
                          </View>
                        </View>
                      ) : (
                        <Text style={formStyles.body}>{msg.body}</Text>
                      )}
                    </View>
                  );
                })}

                <Field
                  label="Reply"
                  placeholder="Write a reply…"
                  value={replyDrafts[thread.id] ?? ''}
                  onChangeText={(val) => setReplyDrafts((prev) => ({ ...prev, [thread.id]: val }))}
                  editable={!busy}
                />
                <Submit
                  label="Send Reply"
                  disabled={busy || !(replyDrafts[thread.id] ?? '').trim()}
                  onPress={() => void handlePostMessage(thread.id)}
                />
              </View>
            );
          })}
        </> : null}

        {/* Tab 6: Faculty Submissions Dashboard (Separately displayed) */}
        {tab === 'submissions' && isOwner ? (
          <View style={{ gap: spacing.sm }}>
            <View style={formStyles.panel}>
              <Text style={formStyles.subheading}>Student Assignment Submissions</Text>
              {selectedAssignment ? (
                <Options label="Select an assignment">
                  {assignmentPosts.map((assignment) => (
                    <Option
                      key={assignment.id}
                      label={assignment.title}
                      selected={selectedAssignment.id === assignment.id}
                      onPress={() => setSelectedAssignmentId(assignment.id)}
                    />
                  ))}
                </Options>
              ) : null}
            </View>

            {assignmentPosts.length === 0 ? (
              <FormMessage message="No assignment posts found in this classroom." />
            ) : null}

            {(selectedAssignment ? [selectedAssignment] : []).map((assign) => {
              const subsForAssign = data.submissions
                .filter((submission) => submission.post_id === assign.id)
                .sort((first, second) => {
                  const firstRoll = personProfilesMap.get(first.student_id)?.roll_number ?? '';
                  const secondRoll = personProfilesMap.get(second.student_id)?.roll_number ?? '';
                  return Number(!firstRoll) - Number(!secondRoll)
                    || firstRoll.localeCompare(secondRoll, undefined, { numeric: true })
                    || (peopleMap.get(first.student_id) ?? '').localeCompare(peopleMap.get(second.student_id) ?? '');
                });
              const deadlinePassed = Boolean(assign.deadline_at && Date.now() > new Date(assign.deadline_at).getTime());

              return (
                <View key={assign.id} style={formStyles.panel}>
                  <View style={cardStyles.line}>
                    <Text style={cardStyles.pill}>ASSIGNMENT</Text>
                    {assign.deadline_at ? (
                      <Text style={[cardStyles.pill, deadlinePassed && { color: statusColors.expired.text }]}>
                        Due {new Date(assign.deadline_at).toLocaleString()}
                      </Text>
                    ) : (
                      <Text style={cardStyles.meta}>No deadline set</Text>
                    )}
                  </View>
                  <Text style={formStyles.subheading}>{assign.title}</Text>
                  <Text style={cardStyles.meta}>
                    Submissions: {subsForAssign.length} / {data.enrollments.length} enrolled students
                  </Text>

                  {subsForAssign.length === 0 ? (
                    <Text style={[formStyles.body, { fontStyle: 'italic', color: colors.inkSecondary, marginTop: 4 }]}>
                      No submissions received yet.
                    </Text>
                  ) : (
                    <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
                      {subsForAssign.map((sub) => {
                        const isLate = Boolean(
                          assign.deadline_at && new Date(sub.submitted_at).getTime() > new Date(assign.deadline_at).getTime(),
                        );
                        const rollNumber = personProfilesMap.get(sub.student_id)?.roll_number;
                        const isGradingThis = gradingSubmissionId === sub.id;
                        const isCommentingThis = commentingSubmissionId === sub.id;
                        const hasScore = sub.marks_awarded !== null && sub.marks_awarded !== undefined;

                        return (
                          <View key={sub.id} style={[styles.editBox, { backgroundColor: colors.bgSurface, marginBottom: spacing.xs }]}>
                            <View style={styles.submissionRow}>
                              <View style={{ flex: 1 }}>
                                <View style={cardStyles.line}>
                                  <Text style={formStyles.label}>{rollNumber ? 'Roll ' + rollNumber + ' \u00b7 ' : ''}{peopleMap.get(sub.student_id) ?? 'Student'}</Text>
                                  {isLate ? (
                                    <Text style={[cardStyles.pill, { color: statusColors.expired.text, backgroundColor: statusColors.expired.background }]}>
                                      Late
                                    </Text>
                                  ) : (
                                    <Text style={[cardStyles.pill, { color: statusColors.current.text, backgroundColor: statusColors.current.background }]}>
                                      On Time
                                    </Text>
                                  )}
                                  {hasScore ? (
                                    <Text style={[cardStyles.pill, { backgroundColor: colors.pastelMint, color: colors.inkPrimary, fontWeight: '700' }]}>
                                      Score: {sub.marks_awarded} / {assign.max_marks || 100} Marks
                                    </Text>
                                  ) : (
                                    <Text style={[cardStyles.pill, { backgroundColor: colors.bgSubtle, color: colors.inkSecondary }]}>
                                      Ungraded
                                    </Text>
                                  )}
                                </View>
                                <Text style={cardStyles.meta}>
                                  Submitted: {new Date(sub.submitted_at).toLocaleString()}
                                  {sub.file_size_bytes ? ` · ${formatFileSize(sub.file_size_bytes)}` : ''}
                                </Text>
                                {sub.notes ? (
                                  <Text style={[formStyles.body, { fontSize: 13, marginTop: 2 }]}>
                                    Student Note: {sub.notes}
                                  </Text>
                                ) : null}
                              </View>
                              <BouncyPressable
                                onPress={() => void Linking.openURL(sub.file_url)}
                                style={styles.downloadIconBtn}
                              >
                                <FileText size={16} color={colors.brandPrimary} />
                                <Text style={formStyles.link}>View File</Text>
                              </BouncyPressable>
                            </View>

                            {/* Private Faculty Comment Display */}
                            {sub.faculty_feedback && !isCommentingThis ? (
                              <View style={{ marginTop: 4, backgroundColor: colors.bgSubtle, padding: 8, borderRadius: layout.controlRadius }}>
                                <View style={[cardStyles.line, { justifyContent: 'space-between' }]}>
                                  <Text style={[formStyles.label, { fontSize: 12, color: colors.inkPrimary }]}>Private Message to Student:</Text>
                                  <BouncyPressable
                                    onPress={() => {
                                      setCommentingSubmissionId(sub.id);
                                      setPrivateComment(sub.faculty_feedback || '');
                                    }}
                                  >
                                    <Text style={[formStyles.link, { fontSize: 12 }]}>Edit Message</Text>
                                  </BouncyPressable>
                                </View>
                                <Text style={[formStyles.body, { fontSize: 13, marginTop: 2 }]}>{sub.faculty_feedback}</Text>
                              </View>
                            ) : null}

                            {/* Separated Private Comment Editor (Anytime: before, during, or after grading) */}
                            {isCommentingThis ? (
                              <View style={{ gap: spacing.xs, marginTop: spacing.xs, paddingTop: spacing.xs, borderTopWidth: 1, borderColor: colors.controlBorder }}>
                                <Text style={[formStyles.label, { color: colors.inkPrimary }]}>
                                  Private Message to Student (Visible ONLY to {peopleMap.get(sub.student_id) ?? 'this student'})
                                </Text>
                                <Field
                                  label="Direct Message / Comment"
                                  placeholder="e.g. Please resubmit appendix B, or check lecture 4 notes..."
                                  value={privateComment}
                                  onChangeText={setPrivateComment}
                                  multiline
                                  maxLength={1000}
                                />
                                <View style={[cardStyles.line, { gap: spacing.xs }]}>
                                  <Submit
                                    label={busy ? 'Sending...' : 'Send Message'}
                                    disabled={busy}
                                    onPress={() => void handleSavePrivateComment(sub)}
                                  />
                                  <BouncyPressable
                                    onPress={() => {
                                      setCommentingSubmissionId(null);
                                      setPrivateComment('');
                                    }}
                                    style={styles.smallActionBtn}
                                  >
                                    <Text style={cardStyles.meta}>Cancel</Text>
                                  </BouncyPressable>
                                </View>
                              </View>
                            ) : null}

                            {/* Separated Faculty Grading Form */}
                            {isGradingThis ? (
                              <View style={{ gap: spacing.xs, marginTop: spacing.xs, paddingTop: spacing.xs, borderTopWidth: 1, borderColor: colors.controlBorder }}>
                                <Text style={[formStyles.label, { color: colors.inkPrimary }]}>
                                  Grade Assignment (Max: {assign.max_marks || 100} Marks)
                                </Text>
                                <Field
                                  label={`Marks Achieved (0 - ${assign.max_marks || 100}) *`}
                                  placeholder={`e.g. ${Math.round((assign.max_marks || 100) * 0.85)}`}
                                  value={gradingMarks}
                                  onChangeText={setGradingMarks}
                                  keyboardType="numeric"
                                  maxLength={6}
                                />
                                <View style={[cardStyles.line, { gap: spacing.xs }]}>
                                  <Submit
                                    label={busy ? 'Saving...' : 'Save Grade'}
                                    disabled={busy || !gradingMarks.trim()}
                                    onPress={() => void handleGradeSubmission(sub, assign)}
                                  />
                                  <BouncyPressable
                                    onPress={() => {
                                      setGradingSubmissionId(null);
                                      setGradingMarks('');
                                    }}
                                    style={styles.smallActionBtn}
                                  >
                                    <Text style={cardStyles.meta}>Cancel</Text>
                                  </BouncyPressable>
                                </View>
                              </View>
                            ) : null}

                            {/* Action Buttons: Grade & Private Comment Separated */}
                            {!isGradingThis && !isCommentingThis ? (
                              <View style={[cardStyles.line, { marginTop: 6, justifyContent: 'flex-end', gap: spacing.xs }]}>
                                <BouncyPressable
                                  onPress={() => {
                                    setCommentingSubmissionId(sub.id);
                                    setPrivateComment(sub.faculty_feedback || '');
                                  }}
                                  style={[styles.smallActionBtn, { backgroundColor: colors.pastelPeriwinkle, paddingHorizontal: 10, paddingVertical: 4, borderRadius: layout.pillRadius }]}
                                >
                                  <Text style={[formStyles.link, { fontSize: 13 }]}>
                                    {sub.faculty_feedback ? 'Edit Private Comment' : '+ Send Private Comment'}
                                  </Text>
                                </BouncyPressable>

                                <BouncyPressable
                                  onPress={() => {
                                    setGradingSubmissionId(sub.id);
                                    setGradingMarks(sub.marks_awarded !== null && sub.marks_awarded !== undefined ? String(sub.marks_awarded) : '');
                                  }}
                                  style={[styles.smallActionBtn, { backgroundColor: colors.pastelLavender, paddingHorizontal: 10, paddingVertical: 4, borderRadius: layout.pillRadius }]}
                                >
                                  <Text style={[formStyles.link, { fontSize: 13 }]}>
                                    {hasScore ? 'Edit Grade' : '+ Enter Grade'}
                                  </Text>
                                </BouncyPressable>
                              </View>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              );
            })}
          </View>
        ) : null}

        {/* Tab 7: Enrolled Students (Faculty only) */}
        {tab === 'students' && isOwner ? (
          <View style={formStyles.panel}>
            <Text style={formStyles.subheading}>Enrolled Students ({data.enrollments.length})</Text>
            {data.enrollments.length === 0 ? (
              <FormMessage message="No students have joined with the classroom code yet." />
            ) : (
              data.enrollments.map((enrollment) => {
                const person = personProfilesMap.get(enrollment.student_id);
                const studentName = person?.full_name ?? peopleMap.get(enrollment.student_id) ?? enrollment.student_id;
                const isReporting = reportingStudentId === enrollment.student_id;
                return (
                  <View key={enrollment.student_id} style={[styles.editBox, { backgroundColor: colors.bgSurface, marginBottom: spacing.xs }]}>
                    <View style={[cardStyles.line, { justifyContent: 'space-between', flexWrap: 'wrap' }]}>
                      <Text style={formStyles.label}>{studentName}</Text>
                      <View style={[cardStyles.line, { gap: 4 }]}>
                        {person?.institutional_id ? (
                          <Text style={[cardStyles.pill, { backgroundColor: colors.pastelLavender, color: colors.inkPrimary }]}>
                            {person.institutional_id}
                          </Text>
                        ) : null}
                        {person?.roll_number ? (
                          <Text style={[cardStyles.pill, { backgroundColor: colors.pastelMint, color: colors.inkPrimary }]}>
                            Roll #{person.roll_number}
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    {person?.email ? (
                      <Text style={[cardStyles.meta, { color: colors.inkSecondary }]}>{person.email}</Text>
                    ) : null}

                    <View style={[cardStyles.line, { justifyContent: 'space-between', marginTop: 2 }]}>
                      <Text style={cardStyles.meta}>
                        {person?.semester ? `Semester ${person.semester}` : ''}
                        {person?.year ? ` · Year ${person.year}` : ''}
                      </Text>
                      <Text style={cardStyles.meta}>Joined {new Date(enrollment.joined_at).toLocaleDateString()}</Text>
                    </View>

                    {isReporting ? (
                      <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
                        <Text style={[formStyles.label, { color: statusColors.expired.text }]}>Report Student to Administrator</Text>
                        <Field
                          label="Reason for report *"
                          placeholder="e.g. Fake account, academic misconduct, unauthorized access"
                          value={reportReason}
                          onChangeText={setReportReason}
                        />
                        <Field
                          label="Additional details"
                          placeholder="Provide any relevant context for the admin..."
                          value={reportDetails}
                          onChangeText={setReportDetails}
                          multiline
                        />
                        <View style={{ flexDirection: 'row', gap: spacing.xs, marginTop: 4 }}>
                          <Submit
                            label={busy ? 'Submitting...' : 'Submit Report'}
                            disabled={!reportReason.trim() || busy}
                            onPress={() => void handleReportStudent()}
                          />
                          <BouncyPressable
                            onPress={() => {
                              setReportingStudentId(null);
                              setReportReason('');
                              setReportDetails('');
                            }}
                            style={[styles.smallActionBtn, { alignSelf: 'center' }]}
                          >
                            <Text style={cardStyles.meta}>Cancel</Text>
                          </BouncyPressable>
                        </View>
                      </View>
                    ) : (
                      <BouncyPressable
                        onPress={() => {
                          setReportingStudentId(enrollment.student_id);
                          setReportReason('');
                          setReportDetails('');
                        }}
                        style={[styles.smallActionBtn, { alignSelf: 'flex-start', marginTop: 4 }]}
                      >
                        <AlertTriangle size={14} color={statusColors.expired.text} />
                        <Text style={[cardStyles.meta, { color: statusColors.expired.text }]}>Report to Admin</Text>
                      </BouncyPressable>
                    )}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        {/* Tab: Submission Tracking & History */}
        {tab === 'history' ? (
          <View style={formStyles.panel}>
            <Text style={formStyles.subheading}>Assignment Submission Tracking</Text>
            <Text style={formStyles.body}>
              {isOwner
                ? 'Overview of student submissions and completion status across all subject assignments.'
                : 'Your submission history and status for coursework in this subject.'}
            </Text>

            {/* Simple Filter: All vs Submitted vs Unsubmitted */}
            <View style={{ marginTop: spacing.xs }}>
              <Options label="Filter by Submission Status">
                <Option
                  label="All Assignments"
                  selected={assignmentSubmissionFilter === 'all'}
                  onPress={() => setAssignmentSubmissionFilter('all')}
                />
                <Option
                  label="Submitted"
                  selected={assignmentSubmissionFilter === 'submitted'}
                  onPress={() => setAssignmentSubmissionFilter('submitted')}
                />
                <Option
                  label="Pending / Unsubmitted"
                  selected={assignmentSubmissionFilter === 'unsubmitted'}
                  onPress={() => setAssignmentSubmissionFilter('unsubmitted')}
                />
              </Options>
            </View>

            {assignmentPosts.length === 0 ? (
              <FormMessage message="No assignments have been posted in this classroom yet." />
            ) : isOwner ? (
              assignmentPosts
                .filter((assign) => {
                  const subsForAssign = data.submissions.filter((s) => s.post_id === assign.id);
                  if (assignmentSubmissionFilter === 'submitted') {
                    return subsForAssign.length > 0;
                  }
                  if (assignmentSubmissionFilter === 'unsubmitted') {
                    return subsForAssign.length < data.enrollments.length;
                  }
                  return true;
                })
                .map((assign) => {
                const subsForAssign = data.submissions.filter((s) => s.post_id === assign.id);
                const isDeadlinePassed = assign.deadline_at && new Date(assign.deadline_at).getTime() < Date.now();

                return (
                  <View key={assign.id} style={[styles.editBox, { marginTop: spacing.sm }]}>
                    <View style={cardStyles.line}>
                      <Text style={cardStyles.pill}>ASSIGNMENT</Text>
                      {assign.deadline_at ? (
                        <Text style={[cardStyles.meta, isDeadlinePassed && { color: statusColors.expired.text }]}>
                          Due: {new Date(assign.deadline_at).toLocaleString()}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={formStyles.label}>{assign.title}</Text>
                    <Text style={cardStyles.meta}>
                      {subsForAssign.length} of {data.enrollments.length} students submitted
                    </Text>

                    <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
                      {data.enrollments.length === 0 ? (
                        <Text style={[formStyles.body, { color: colors.inkSecondary, fontStyle: 'italic' }]}>
                          No students enrolled yet.
                        </Text>
                      ) : (
                        data.enrollments
                          .filter((enr) => {
                            const sub = subsForAssign.find((s) => s.student_id === enr.student_id);
                            if (assignmentSubmissionFilter === 'submitted') return Boolean(sub);
                            if (assignmentSubmissionFilter === 'unsubmitted') return !sub;
                            return true;
                          })
                          .map((enr) => {
                          const sub = subsForAssign.find((s) => s.student_id === enr.student_id);
                          const studentName = peopleMap.get(enr.student_id) ?? enr.student_id;
                          const isLate = Boolean(sub && assign.deadline_at && new Date(sub.submitted_at).getTime() > new Date(assign.deadline_at).getTime());

                          return (
                            <View key={enr.student_id} style={styles.studentSubRow}>
                              <View style={{ flex: 1 }}>
                                <Text style={[formStyles.body, { fontWeight: '600', fontSize: 13 }]}>{studentName}</Text>
                                {sub ? (
                                  <Text style={cardStyles.meta}>
                                    Submitted: {new Date(sub.submitted_at).toLocaleString()}
                                    {sub.file_name ? ` · ${sub.file_name}` : ''}
                                  </Text>
                                ) : (
                                  <Text style={[cardStyles.meta, isDeadlinePassed ? { color: statusColors.expired.text } : null]}>
                                    {isDeadlinePassed ? 'Missing / Overdue' : 'Not submitted yet'}
                                  </Text>
                                )}
                              </View>
                              {sub ? (
                                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                                  {sub.marks_awarded !== null && sub.marks_awarded !== undefined ? (
                                    <Text style={[cardStyles.pill, { color: colors.inkPrimary, backgroundColor: colors.bgSubtle, fontWeight: '700' }]}>
                                      {sub.marks_awarded} / {assign.max_marks || 100}
                                    </Text>
                                  ) : (
                                    <Text style={[cardStyles.pill, { color: colors.inkSecondary, backgroundColor: colors.bgSubtle }]}>
                                      Ungraded
                                    </Text>
                                  )}
                                  <Text style={[cardStyles.pill, isLate ? { color: statusColors.expired.text, backgroundColor: statusColors.expired.background } : { color: statusColors.current.text, backgroundColor: statusColors.current.background }]}>
                                    {isLate ? 'Late' : 'On Time'}
                                  </Text>
                                  <BouncyPressable onPress={() => void Linking.openURL(sub.file_url)} style={styles.downloadIconBtn}>
                                    <FileText size={14} color={colors.brandPrimary} />
                                  </BouncyPressable>
                                </View>
                              ) : (
                                <Text style={[cardStyles.pill, { color: colors.inkSecondary, backgroundColor: colors.bgSubtle }]}>
                                  Pending
                                </Text>
                              )}
                            </View>
                          );
                        })
                      )}
                    </View>
                  </View>
                );
              })
            ) : (
              assignmentPosts
                .filter((assign) => {
                  const mySub = profile ? data.submissions.find((s) => s.post_id === assign.id && s.student_id === profile.id) : null;
                  if (assignmentSubmissionFilter === 'submitted') return Boolean(mySub);
                  if (assignmentSubmissionFilter === 'unsubmitted') return !mySub;
                  return true;
                })
                .map((assign) => {
                const mySub = profile ? data.submissions.find((s) => s.post_id === assign.id && s.student_id === profile.id) : null;
                const isDeadlinePassed = assign.deadline_at && new Date(assign.deadline_at).getTime() < Date.now();
                const isLate = Boolean(mySub && assign.deadline_at && new Date(mySub.submitted_at).getTime() > new Date(assign.deadline_at).getTime());

                return (
                  <View key={assign.id} style={[styles.editBox, { marginTop: spacing.sm }]}>
                    <View style={cardStyles.line}>
                      <Text style={formStyles.label}>{assign.title}</Text>
                      {mySub ? (
                        <Text style={[cardStyles.pill, isLate ? { color: statusColors.expired.text, backgroundColor: statusColors.expired.background } : { color: statusColors.current.text, backgroundColor: statusColors.current.background }]}>
                          {isLate ? 'Submitted Late' : 'Submitted On Time'}
                        </Text>
                      ) : isDeadlinePassed ? (
                        <Text style={[cardStyles.pill, { color: statusColors.expired.text, backgroundColor: statusColors.expired.background }]}>
                          Overdue
                        </Text>
                      ) : (
                        <Text style={[cardStyles.pill, { color: statusColors.updated.text, backgroundColor: statusColors.updated.background }]}>
                          Due Soon
                        </Text>
                      )}
                    </View>
                    {assign.deadline_at ? (
                      <View style={{ marginTop: 2, gap: 4 }}>
                        <Text style={cardStyles.meta}>Deadline: {new Date(assign.deadline_at).toLocaleString()}</Text>
                        <CountdownTimer
                          deadlineAt={assign.deadline_at}
                          label="Submission Countdown"
                          compact
                        />
                      </View>
                    ) : null}

                    {mySub ? (
                      <View style={{ marginTop: spacing.xs, gap: 4 }}>
                        <Text style={cardStyles.meta}>
                          Uploaded: {new Date(mySub.submitted_at).toLocaleString()}
                          {mySub.file_name ? ` · ${mySub.file_name}` : ''}
                        </Text>
                        <BouncyPressable onPress={() => void Linking.openURL(mySub.file_url)} style={[styles.attachmentChip, { alignSelf: 'flex-start' }]}>
                          <FileText size={14} color={colors.brandPrimary} />
                          <Text style={formStyles.link}>{mySub.file_name || 'View Uploaded File'}</Text>
                        </BouncyPressable>

                        {/* Grading & Private Feedback Display */}
                        <View style={{ marginTop: 4, gap: 4 }}>
                          {mySub.marks_awarded !== null && mySub.marks_awarded !== undefined ? (
                            <View style={{ backgroundColor: colors.bgSubtle, borderWidth: 1, borderColor: colors.controlBorder, borderRadius: 8, padding: spacing.sm }}>
                              <Text style={[formStyles.label, { fontSize: 13, color: colors.inkPrimary }]}>
                                Score: {mySub.marks_awarded} / {assign.max_marks || 100}
                              </Text>
                            </View>
                          ) : (
                            <Text style={[cardStyles.meta, { fontStyle: 'italic' }]}>Pending evaluation by faculty</Text>
                          )}

                          {mySub.faculty_feedback ? (
                            <View style={{ backgroundColor: colors.bgSubtle, padding: 8, borderRadius: layout.controlRadius, borderWidth: 1, borderColor: colors.pastelLavender }}>
                              <Text style={[formStyles.label, { fontSize: 12, color: colors.inkPrimary }]}>Faculty Feedback (Private to you):</Text>
                              <Text style={[formStyles.body, { fontSize: 13, marginTop: 2 }]}>{mySub.faculty_feedback}</Text>
                            </View>
                          ) : null}
                        </View>
                      </View>
                    ) : (
                      <Text style={[formStyles.body, { color: colors.inkSecondary, fontSize: 13, marginTop: 4 }]}>
                        Go to the Assignments tab to submit your work before the deadline.
                      </Text>
                    )}
                  </View>
                );
              })
            )}
          </View>
        ) : null}

        {/* Tab 8: Moderation & Activity Log (Faculty only) */}
        {tab === 'audit' && isOwner ? (
          <View style={formStyles.panel}>
            <Text style={formStyles.subheading}>Classroom Activity Log</Text>
            <Options label="Filter activity">
              <Option label="All activity" selected={auditFilter === 'all'} onPress={() => setAuditFilter('all')} />
              <Option label="Unsubmitted" selected={auditFilter === 'unsubmitted'} onPress={() => setAuditFilter('unsubmitted')} />
              <Option label="Edited" selected={auditFilter === 'edited'} onPress={() => setAuditFilter('edited')} />
              <Option label="Deleted" selected={auditFilter === 'deleted'} onPress={() => setAuditFilter('deleted')} />
            </Options>
            {visibleModerationLogs.length === 0 ? (
              <FormMessage message="No activity recorded for this filter." />
            ) : null}
            <View style={{ gap: spacing.xs, marginTop: spacing.xs }}>
              {visibleModerationLogs.map((log) => {
                const actorName = peopleMap.get(log.actor_id) ?? 'Member';
                const isDelete = log.action_type.endsWith('_deleted') || log.action_type === 'submission_unsubmitted';
                const actionLabel =
                  log.action_type === 'thread_edited'
                    ? 'Edited discussion topic'
                    : log.action_type === 'thread_deleted'
                    ? 'Deleted discussion topic'
                    : log.action_type === 'message_edited'
                    ? 'Edited reply in'
                    : log.action_type === 'submission_unsubmitted'
                    ? 'Unsubmitted assignment file'
                    : 'Deleted reply in';

                return (
                  <View key={log.id} style={styles.logCard}>
                    <View style={cardStyles.line}>
                      <Text style={[cardStyles.pill, isDelete && { color: statusColors.expired.text, backgroundColor: statusColors.expired.background }]}>
                        {actionLabel.toUpperCase()}
                      </Text>
                      <Text style={cardStyles.meta}>{new Date(log.created_at).toLocaleString()}</Text>
                    </View>
                    <Text style={formStyles.label}>
                      {actorName} · &quot;{log.thread_title}&quot;
                    </Text>

                    {isDelete ? (
                      <Text style={[formStyles.body, { color: statusColors.expired.text, fontStyle: 'italic' }]}>
                        {log.action_type === 'submission_unsubmitted' ? 'Withdrawn ' : 'Original text deleted: '}&quot;{log.previous_content}&quot;
                      </Text>
                    ) : (
                      <View style={{ gap: 2, marginTop: 2 }}>
                        <Text style={[formStyles.body, { color: colors.inkSecondary, fontSize: 13 }]}>
                          Previous: &quot;{log.previous_content}&quot;
                        </Text>
                        <Text style={[formStyles.body, { color: colors.inkPrimary, fontWeight: '600', fontSize: 13 }]}>
                          Updated to: &quot;{log.next_content}&quot;
                        </Text>
                      </View>
                    )}
                  </View>
                );
              })}
            </View>
          </View>
        ) : null}
      </> : null}
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.xs,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
  },
  smallActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  codeBox: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.controlRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  codeText: { fontFamily: typography.metadata, fontSize: 20, color: colors.inkPrimary, letterSpacing: 2 },
  codeActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  closedBanner: {
    backgroundColor: statusColors.expired.background,
    borderRadius: layout.controlRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  closedText: { color: statusColors.expired.text, fontFamily: typography.heading, fontSize: 13 },
  editBox: {
    backgroundColor: colors.bgSurface,
    borderWidth: 1.5,
    borderColor: colors.controlBorder,
    borderRadius: layout.controlRadius,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  uploadBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: colors.pillActiveBg,
    borderRadius: layout.controlRadius,
    minHeight: layout.controlHeight,
    paddingHorizontal: spacing.sm,
  },
  uploadBtnDisabled: { backgroundColor: colors.bgSubtle },
  uploadBtnText: { color: colors.onAction, fontFamily: typography.heading, fontSize: 14 },
  attachmentPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.pillRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    alignSelf: 'flex-start',
  },
  attachmentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.controlRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
  },
  submissionsBox: {
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.controlRadius,
    padding: spacing.xs,
    gap: 4,
  },
  studentSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    paddingHorizontal: 4,
    gap: spacing.xs,
  },
  unsubmitBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: layout.controlRadius,
    backgroundColor: statusColors.expired.background,
  },
  messageBubble: {
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.controlRadius,
    padding: spacing.xs,
    gap: 2,
    marginTop: 4,
  },
  submissionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.controlRadius,
    padding: spacing.sm,
    gap: spacing.xs,
  },
  downloadIconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  logCard: {
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.controlRadius,
    padding: spacing.sm,
    gap: 2,
  },
});
