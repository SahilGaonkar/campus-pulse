import { useCallback, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import type * as DocumentPicker from 'expo-document-picker';
import { Text, View } from 'react-native';

import { ConflictAlertBanner } from '../../components/announcements/ConflictAlertBanner';
import { AudienceFields } from '../../components/ui/AudienceFields';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { DatePickerField, TimePickerField } from '../../components/ui/DateTimePickerField';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import {
  campusAudience,
  campusDay,
  campusTime,
  canEditNotice,
  catalog,
  errorMessage,
  noticeList,
  rows,
  subjectList,
  subjectPostsList,
  useCampusData,
} from '../../lib/campus';
import { findConflictsForDraft, toScheduleItems, type BatchScheduleItem } from '../../lib/conflictDetector';
import type { Announcement, Audience } from '../../lib/database.types';
import { pickDocuments, readAssetBytes } from '../../lib/fileUpload';
import { supabase } from '../../lib/supabase';
import { canPublish, useAuth } from '../../providers/AuthProvider';

const limit = 20 * 1024 * 1024;
type PendingFile = { asset: DocumentPicker.DocumentPickerAsset; key: string; uploaded: boolean };

export default function Editor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { profile } = useAuth();
  const allowed = canPublish(profile);
  const load = useCallback(async (signal: AbortSignal) => {
    if (!allowed) return null;
    const [reference, notice, allNotices, allSubjectPosts, allSubjects] = await Promise.all([
      catalog(signal),
      id ? supabase.from('announcements').select('*').eq('id', id).abortSignal(signal).single().then(rows) : null,
      noticeList(signal),
      subjectPostsList(signal),
      subjectList(signal),
    ]);
    const scheduleItems = toScheduleItems(allNotices, allSubjectPosts, allSubjects);
    return { ...reference, notice, scheduleItems };
  }, [allowed, id]);
  const { data, error, loading } = useCampusData(load);
  return (
    <CampusScreen includeBottom title={id ? 'Edit announcement' : 'Create announcement'}
      backHref={id ? { pathname: '/announcement/[id]', params: { id } } : '/publish'}>
      {!allowed && <FormMessage message={profile && profile.role !== 'student' ? 'Pending Admin Verification' : 'Publisher access required.'} />}
      {allowed && loading && <SkeletonCards />}
      {error ? <FormMessage message={error} error /> : null}
      {allowed && data && profile && (data.notice && !canEditNotice(profile, data.notice)
        ? <FormMessage message="You do not have permission to edit this announcement." error />
        : <Composer key={data.notice?.id ?? 'new'} {...data} publisher={profile.id}
            lockDepartment={Boolean(data.notice && data.notice.publisher_id !== profile.id && profile.role === 'dept_coordinator')} />)}
    </CampusScreen>
  );
}

function Composer({ notice, categories, departments, courses, scheduleItems, publisher, lockDepartment }: Awaited<ReturnType<typeof catalog>> & {
  notice: Announcement | null;
  scheduleItems: BatchScheduleItem[];
  publisher: string;
  lockDepartment: boolean;
}) {
  const router = useRouter();
  const { profile } = useAuth();
  const [title, setTitle] = useState(notice?.title ?? '');
  const [body, setBody] = useState(notice?.body ?? '');
  const [eventDate, setEventDate] = useState(notice?.event_date ?? '');
  const [eventTime, setEventTime] = useState(notice?.event_time ?? '');
  const [location, setLocation] = useState(notice?.location ?? '');
  const [deadlineDate, setDeadlineDate] = useState(notice?.deadline_at ? campusDay(notice.deadline_at) : '');
  const [deadlineTime, setDeadlineTime] = useState(notice?.deadline_at ? campusTime(notice.deadline_at) : '23:59');
  const [category, setCategory] = useState(notice?.category_id ?? '');
  const [audience, setAudience] = useState<Audience>(notice ? {
    department_id: notice.department_id,
    course_id: notice.course_id,
    year: notice.year,
    semester: notice.semester,
  } : campusAudience);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [savedId, setSavedId] = useState<string>();
  const [confirmConflict, setConfirmConflict] = useState(false);
  const committed = useRef<string | undefined>(undefined);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [attachmentError, setAttachmentError] = useState('');
  const [showValidation, setShowValidation] = useState(false);
  const titleError = title.trim() ? '' : 'Enter a title.';
  const bodyError = body.trim() ? '' : 'Enter the announcement details.';
  const categoryError = category ? '' : 'Choose a category.';

  const isHoliday = categories.find((c) => c.id === category)?.slug === 'holidays';
  const isOfficeStaff = profile?.role === 'office_staff';
  const [holidayType, setHolidayType] = useState<'single' | 'multiple'>(() => {
    return notice?.event_end_date && notice.event_end_date !== notice.event_date ? 'multiple' : 'single';
  });
  const [eventEndDate, setEventEndDate] = useState(notice?.event_end_date ?? '');

  // Restrict general announcements:
  // 1. No subject-level assignments in campus publisher
  // 2. Office staff cannot publish 'assignments'
  const generalCategories = notice
    ? categories
    : categories.filter((c) => {
        if (c.slug === 'assignments') return false;
        return true;
      });

  const draftConflicts = eventDate
    ? findConflictsForDraft(
        {
          id: notice?.id,
          event_date: eventDate,
          event_time: eventTime || null,
          course_id: audience.course_id,
          year: audience.year,
          semester: audience.semester,
        },
        scheduleItems,
      )
    : [];

  async function pick() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setAttachmentError('');
    try {
      const picked = await pickDocuments({ multiple: true });
      if (!picked.length) return;
      if (picked.some((asset) => (asset.size ?? 0) > limit)) {
        setAttachmentError('Choose files that are 20 MB or smaller.');
        return;
      }
      setFiles((previous) => [...previous, ...picked.map((asset, index) => ({
        asset, key: Date.now() + '-' + Math.random().toString(36).slice(2) + '-' + index, uploaded: false,
      }))]);
    } catch (failure) { setAttachmentError(errorMessage(failure, 'Could not open the file picker. Please try again.')); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function save() {
    if (busyRef.current) return;
    setError('');
    setShowValidation(true);
    if (!committed.current) {
      if (titleError || bodyError || categoryError) return;
      if (draftConflicts.length > 0 && !confirmConflict) {
        setConfirmConflict(true);
        setError('Review the overlapping notices before confirming publication.');
        return;
      }
    }

    busyRef.current = true;
    setBusy(true);
    try {
      let id = committed.current;
      if (!id) {
        const deadlineAt = deadlineDate
          ? new Date(`${deadlineDate}T${deadlineTime || '23:59'}:00+05:30`).toISOString()
          : null;
        const payload = {
          title: title.trim(),
          body: body.trim(),
          category_id: category,
          ...audience,
          event_date: eventDate || null,
          event_end_date: isHoliday
            ? (holidayType === 'multiple' && eventEndDate ? eventEndDate : (eventDate || null))
            : null,
          event_time: eventTime || null,
          location: location.trim() || null,
          deadline_at: deadlineAt,
        };
        const result = notice
          ? await supabase.from('announcements').update(payload).eq('id', notice.id)
              .eq('version_number', notice.version_number).select('id').maybeSingle()
          : await supabase.from('announcements').insert({ ...payload, publisher_id: publisher }).select('id').single();
        if (result.error) throw result.error;
        if (!result.data) throw new Error('This announcement changed. Reopen it before editing.');
        id = result.data.id;
        committed.current = id;
        setSavedId(id);
      }
      const bucket = supabase.storage.from('campus-attachments');
      for (const pending of files) {
        const { asset, key } = pending;
        const fileName = asset.name.replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120) || 'attachment';
        const path = [publisher, id, key + '-' + fileName].join('/');
        const url = bucket.getPublicUrl(path).data.publicUrl;
        let bytes = asset.size ?? null;
        if (!pending.uploaded) {
          const { data: buffer, byteLength, safeName: cleanSafeName } = await readAssetBytes(asset);
          if (byteLength > limit) throw new Error(asset.name + ' exceeds 20 MB.');
          bytes = byteLength;
          const upload = await bucket.upload(path, buffer, {
            contentType: asset.mimeType || 'application/octet-stream', upsert: true,
          });
          if (upload.error) throw upload.error;
          pending.uploaded = true;
        }
        const { error: attachmentError } = await supabase.from('announcement_attachments').upsert({
          announcement_id: id, file_name: asset.name, file_url: url,
          file_size_bytes: bytes, mime_type: asset.mimeType ?? null,
        }, { onConflict: 'announcement_id,file_url', ignoreDuplicates: true });
        if (attachmentError) throw attachmentError;
        setFiles((previous) => previous.filter((entry) => entry.key !== key));
      }
      router.replace({ pathname: '/announcement/[id]', params: { id } });
    } catch (failure) {
      setError(committed.current
        ? 'Announcement saved. Some attachments could not be added. Select Retry attachments.'
        : errorMessage(failure, notice ? 'Could not save your changes. Please try again.' : 'Could not publish the announcement. Please try again.'));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={formStyles.panel}>
      <FormMessage message="General campus & department-wide announcements only. Subject-specific assignments, syllabus, and class updates must be published inside that Subject's Classroom." />
      {!savedId && <>
        <Field label="Title" value={title} maxLength={200} onChangeText={setTitle} error={showValidation ? titleError : undefined} />
        <Options label="Category" error={showValidation ? categoryError : undefined}>
          {generalCategories.map(({ id, name }) => <Option key={id} label={name} selected={id === category} onPress={() => setCategory(id)} />)}
        </Options>
        {!lockDepartment && <Option label="All Campus" selected={Object.values(audience).every((value) => value === null)}
          onPress={() => { setAudience(campusAudience); setConfirmConflict(false); }} />}
        <AudienceFields audience={audience} onChange={(next) => { setAudience(next); setConfirmConflict(false); }} departments={departments} courses={courses} lockDepartment={lockDepartment} />
        {isHoliday && (
          <Options label="Holiday Duration">
            <Option
              label="Single Day Holiday"
              selected={holidayType === 'single'}
              onPress={() => {
                setHolidayType('single');
                setEventEndDate('');
              }}
            />
            <Option
              label="Multiple Days Holiday"
              selected={holidayType === 'multiple'}
              onPress={() => setHolidayType('multiple')}
            />
          </Options>
        )}
        <DatePickerField
          label={isHoliday ? (holidayType === 'multiple' ? 'Holiday Start Date' : 'Holiday Date') : 'Event Date (optional)'}
          value={eventDate}
          onChange={(v) => { setEventDate(v); setConfirmConflict(false); }}
        />
        {isHoliday && holidayType === 'multiple' && (
          <DatePickerField
            label="Holiday End Date"
            value={eventEndDate}
            onChange={setEventEndDate}
          />
        )}
        <TimePickerField label="Event Time (optional)" value={eventTime} onChange={(v) => { setEventTime(v); setConfirmConflict(false); }} />
        <Field label="Room / location (optional)" value={location} maxLength={200} onChangeText={setLocation} />
        <DatePickerField label="Deadline Date (optional)" value={deadlineDate} onChange={setDeadlineDate} />
        {deadlineDate ? (
          <TimePickerField label="Deadline Time" value={deadlineTime} onChange={setDeadlineTime} allowClear={false} />
        ) : null}
        <Field label="Body" value={body} multiline maxLength={20000} onChangeText={setBody} error={showValidation ? bodyError : undefined} />
      </>}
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
      <Submit label="Attach PDF or file" onPress={() => void pick()} disabled={busy} />
      {attachmentError ? <FormMessage error message={attachmentError} /> : null}
      {files.map(({ asset, key, uploaded }) => <View key={key} style={{ gap: 8 }}>
        <Text style={formStyles.body}>{asset.name}</Text>
        {!uploaded && <Submit label="Remove file" disabled={busy}
          onPress={() => setFiles((previous) => previous.filter((entry) => entry.key !== key))} />}
      </View>)}
      {error ? <FormMessage error message={error} /> : null}
      <Submit
        label={busy ? 'Working…' : savedId ? 'Retry attachments' : confirmConflict ? 'Confirm & Publish Anyway' : notice ? 'Save changes' : 'Publish announcement'}
        disabled={busy}
        onPress={() => void save()}
      />
    </View>
  );
}
