import { useCallback, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';
import { isMatch } from 'date-fns';
import { Text, View } from 'react-native';
import { AudienceFields } from '../../components/ui/AudienceFields';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { campusAudience, campusDay, canEditNotice, catalog, errorMessage, rows, useCampusData } from '../../lib/campus';
import type { Announcement, Audience } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { canPublish, useAuth } from '../../providers/AuthProvider';

const fields = [
  ['title', 'Title'], ['event_date', 'Event date (YYYY-MM-DD)'], ['event_time', 'Event time (HH:mm)'],
  ['location', 'Room / location'], ['deadline_at', 'Deadline date (YYYY-MM-DD, campus time)'],
  ['conflict_key', 'Conflict key (optional)'], ['body', 'Body'],
] as const;
const limit = 20 * 1024 * 1024;
type PendingFile = { asset: DocumentPicker.DocumentPickerAsset; key: string; uploaded: boolean };

export default function Editor() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { profile } = useAuth();
  const allowed = canPublish(profile);
  const load = useCallback(async (signal: AbortSignal) => {
    if (!allowed) return null;
    const [reference, notice] = await Promise.all([
      catalog(signal),
      id ? supabase.from('announcements').select('*').eq('id', id).abortSignal(signal).single().then(rows) : null,
    ]);
    return { ...reference, notice };
  }, [allowed, id]);
  const { data, error, loading } = useCampusData(load);
  return (
    <CampusScreen includeBottom title={id ? 'Edit announcement' : 'Create announcement'}
      backHref={id ? { pathname: '/announcement/[id]', params: { id } } : '/publish'}>
      {!allowed && <FormMessage message={profile && profile.role !== 'student' ? 'Pending Admin Verification' : 'Publisher access required.'} />}
      {allowed && loading && <SkeletonCards />}
      {error && <FormMessage message={error} error />}
      {allowed && data && profile && (data.notice && !canEditNotice(profile, data.notice)
        ? <FormMessage message="You do not have permission to edit this announcement." error />
        : <Composer key={data.notice?.id ?? 'new'} {...data} publisher={profile.id}
            lockDepartment={Boolean(data.notice && data.notice.publisher_id !== profile.id && profile.role === 'dept_coordinator')} />)}
    </CampusScreen>
  );
}

function Composer({ notice, categories, departments, courses, publisher, lockDepartment }: Awaited<ReturnType<typeof catalog>> & {
  notice: Announcement | null; publisher: string; lockDepartment: boolean;
}) {
  const router = useRouter();
  const [values, setValues] = useState(() => ({
    title: notice?.title ?? '', body: notice?.body ?? '', event_date: notice?.event_date ?? '',
    event_time: notice?.event_time ?? '', location: notice?.location ?? '',
    deadline_at: notice?.deadline_at ? campusDay(notice.deadline_at) : '',
    conflict_key: notice?.conflict_key ?? '',
  }));
  const [category, setCategory] = useState(notice?.category_id ?? '');
  const [audience, setAudience] = useState<Audience>(notice ? {
    department_id: notice.department_id, course_id: notice.course_id, semester: notice.semester,
  } : campusAudience);
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [savedId, setSavedId] = useState<string>();
  const committed = useRef<string | undefined>(undefined);
  const busyRef = useRef(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function pick() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      const result = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true });
      if (result.canceled) return;
      if (result.assets.some((asset) => (asset.size ?? 0) > limit)) throw new Error('Each attachment must be 20 MB or smaller.');
      setFiles((previous) => [...previous, ...result.assets.map((asset, index) => ({
        asset, key: Date.now() + '-' + Math.random().toString(36).slice(2) + '-' + index, uploaded: false,
      }))]);
    } catch (failure) { setError(errorMessage(failure)); }
    finally { busyRef.current = false; setBusy(false); }
  }

  async function save() {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError('');
    try {
      let id = committed.current;
      if (!id) {
        const title = values.title.trim();
        const body = values.body.trim();
        if (!title || !body || !category) throw new Error('Enter a title and body, and choose a category.');
        for (const value of [values.event_date, values.deadline_at]) {
          if (value && (!/^\d{4}-\d{2}-\d{2}$/.test(value) || !isMatch(value, 'yyyy-MM-dd'))) {
            throw new Error('Enter a valid date in YYYY-MM-DD format.');
          }
        }
        if (values.event_time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(values.event_time) && values.event_time !== notice?.event_time) {
          throw new Error('Enter a 24-hour time in HH:mm format.');
        }
        const payload = {
          title, body, category_id: category, ...audience,
          event_date: values.event_date || null, event_time: values.event_time || null,
          location: values.location.trim() || null, conflict_key: values.conflict_key.trim() || null,
          deadline_at: values.deadline_at === (notice?.deadline_at
            ? campusDay(notice.deadline_at) : '')
            ? notice?.deadline_at ?? null : values.deadline_at ? new Date(values.deadline_at + 'T23:59:59+05:30').toISOString() : null,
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
          const buffer = await (asset.file ?? new File(asset.uri)).arrayBuffer();
          if (buffer.byteLength > limit) throw new Error(asset.name + ' exceeds 20 MB.');
          bytes = buffer.byteLength;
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
      const prefix = committed.current ? 'Announcement saved. Attachment processing stopped. ' : '';
      setError(prefix + errorMessage(failure));
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <View style={formStyles.panel}>
      {!savedId && <>
        <Field label="Title" value={values.title} maxLength={200} onChangeText={(title) => setValues({ ...values, title })} />
        <Options label="Category">
          {categories.map(({ id, name }) => <Option key={id} label={name} selected={id === category} onPress={() => setCategory(id)} />)}
        </Options>
        {!lockDepartment && <Option label="All Campus" selected={Object.values(audience).every((value) => value === null)}
          onPress={() => setAudience(campusAudience)} />}
        <AudienceFields audience={audience} onChange={setAudience} departments={departments} courses={courses} lockDepartment={lockDepartment} />
        {fields.slice(1).map(([key, label]) => <Field key={key} label={label} value={values[key]} multiline={key === 'body'}
          maxLength={key === 'body' ? 20000 : 200} onChangeText={(value) => setValues({ ...values, [key]: value })} />)}
      </>}
      <Submit label="Attach PDF or file" onPress={() => void pick()} disabled={busy} />
      {files.map(({ asset, key, uploaded }) => <View key={key} style={{ gap: 8 }}>
        <Text style={formStyles.body}>{asset.name}</Text>
        {!uploaded && <Submit label="Remove file" disabled={busy}
          onPress={() => setFiles((previous) => previous.filter((entry) => entry.key !== key))} />}
      </View>)}
      {error && <FormMessage error message={error} />}
      <Submit label={busy ? 'Working…' : savedId ? 'Retry attachments' : notice ? 'Save changes' : 'Publish announcement'}
        disabled={busy} onPress={() => void save()} />
    </View>
  );
}
