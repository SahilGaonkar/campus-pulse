import { useCallback, useState } from 'react';
import { Link } from 'expo-router';
import { Modal, Text, View } from 'react-native';
import { QueriesSkeleton } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { allRows, catalog, directory, errorMessage, noticeList, useCampusData } from '../../lib/campus';
import type { QueryStatus, StudentQuery } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';

const statuses: Record<QueryStatus, string> = { pending: 'Pending', in_review: 'In Review', resolved: 'Resolved' };
const live = ['student_queries', 'announcements'] as const;
const statusValues = Object.keys(statuses) as QueryStatus[];

export default function Queries() {
  const { profile } = useAuth();
  const userId = profile?.id;
  const isStudent = profile?.role === 'student';
  const isAdmin = profile?.role === 'admin';
  const isFacultyOrStaff = Boolean(profile && (profile.role === 'faculty' || profile.role === 'office_staff'));
  // Triage queue: only admin and verified office_staff/coordinators
  const triage = isAdmin || Boolean(profile?.is_verified &&
    (profile.role === 'dept_coordinator' || profile.role === 'office_staff'));

  const [filter, setFilter] = useState<QueryStatus>('pending');
  const [modal, setModal] = useState(false);
  const [category, setCategory] = useState('');
  const [announcement, setAnnouncement] = useState('');
  const [noticeSearch, setNoticeSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [userViewMode, setUserViewMode] = useState<'my' | 'triage'>(triage ? 'triage' : 'my');

  const load = useCallback(async (signal: AbortSignal) => {
    if (!userId) return null;
    const [queries, reference, notices, people] = await Promise.all([
      allRows((from, to) => {
        let query = supabase.from('student_queries').select('*');
        if (triage && userViewMode === 'triage') {
          query = query.eq('status', filter);
        } else {
          query = query.eq('student_id', userId);
        }
        return query.order('updated_at', { ascending: false }).order('id').range(from, to).abortSignal(signal);
      }),
      catalog(signal), noticeList(signal), directory(signal),
    ]);
    return { queries, notices, people, ...reference };
  }, [userId, triage, userViewMode, filter]);
  const { data, error, loading, refresh } = useCampusData(load, live);

  async function submit() {
    if (!userId || busy) return;
    setMessage('');
    if (!category || !subject.trim() || !description.trim()) {
      setMessage('Choose a category and enter a subject and description.');
      return;
    }
    setBusy(true);
    try {
      const { error: failure } = await supabase.from('student_queries').insert({
        student_id: userId, category_id: category, announcement_id: announcement || null,
        subject: subject.trim(), description: description.trim(),
      });
      if (failure) throw failure;
      setModal(false);
      setSubject(''); setDescription(''); setCategory(''); setAnnouncement(''); setNoticeSearch('');
      refresh();
    } catch (failure) { setMessage(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  const people = new Map(data?.people.map(({ id, full_name }) => [id, full_name]));
  const categories = new Map(data?.categories.map(({ id, name }) => [id, name]));
  const notices = new Map(data?.notices.map(({ id, title }) => [id, title]));
  const choices = data?.notices.filter(({ title }) => title.toLowerCase().includes(noticeSearch.trim().toLowerCase())).slice(0, 12);

  return (
    <CampusScreen title={triage && userViewMode === 'triage' ? 'Front-desk triage' : 'Help & Queries'}>
      {triage && (
        <Options label="View">
          <Option label="Triage Queue" selected={userViewMode === 'triage'} onPress={() => setUserViewMode('triage')} />
          <Option label="My Queries to Admin" selected={userViewMode === 'my'} onPress={() => setUserViewMode('my')} />
        </Options>
      )}

      {(isStudent || isFacultyOrStaff || userViewMode === 'my') && (
        <Submit
          label={isFacultyOrStaff ? 'Ask for Help / Query with Admin' : 'Submit a query'}
          onPress={() => { setMessage(''); setModal(true); }}
        />
      )}

      {triage && userViewMode === 'triage' && (
        <Options label="Queue status">
          {statusValues.map((status) => <Option key={status} label={statuses[status]} selected={status === filter} onPress={() => setFilter(status)} />)}
        </Options>
      )}
      {loading && <QueriesSkeleton />}
      {error && <FormMessage error message={error} />}
      {data && !data.queries.length && <FormMessage message="No queries to display." />}
      {data?.queries.map((query) => (
        <View key={query.id} style={formStyles.panel}>
          <Text style={formStyles.label}>{statuses[query.status].toUpperCase()} · {categories.get(query.category_id)}</Text>
          <Text style={formStyles.subheading}>{query.subject}</Text>
          {triage && userViewMode === 'triage' && <Text style={formStyles.body}>{people.get(query.student_id)} · {new Date(query.created_at).toLocaleString()}</Text>}
          <Text style={formStyles.body}>{query.description}</Text>
          {query.announcement_id && <Link href={{ pathname: '/announcement/[id]', params: { id: query.announcement_id } }}
            style={formStyles.link}>{notices.get(query.announcement_id) ?? 'Linked announcement'}</Link>}
          {query.staff_response && <>
            <Text style={formStyles.label}>Official response{query.resolved_by && people.has(query.resolved_by)
              ? ' · ' + people.get(query.resolved_by) : ''}</Text>
            <Text style={formStyles.body}>{query.staff_response}</Text>
          </>}
          {triage && userViewMode === 'triage' && <TriageForm query={query} refresh={refresh} />}
        </View>
      ))}
      <Modal visible={modal} animationType="fade" onRequestClose={() => { if (!busy) setModal(false); }}>
        <CampusScreen includeBottom title={isFacultyOrStaff ? 'Help / Query with Admin' : 'New query'}>
          <Options label="Category">
            {data?.categories.map(({ id, name }) => <Option key={id} label={name} selected={id === category} onPress={() => setCategory(id)} />)}
          </Options>
          <Field label="Find an announcement to link (optional)" value={noticeSearch} onChangeText={setNoticeSearch} />
          <Options label="Linked announcement">
            <Option label="None" selected={!announcement} onPress={() => setAnnouncement('')} />
            {announcement && !choices?.some(({ id }) => id === announcement) &&
              <Option label={notices.get(announcement) ?? 'Selected announcement'} selected onPress={() => setAnnouncement('')} />}
            {choices?.map(({ id, title }) => <Option key={id} label={title} selected={id === announcement} onPress={() => setAnnouncement(id)} />)}
          </Options>
          <Field label="Subject" value={subject} maxLength={200} onChangeText={setSubject} />
          <Field label="Description" value={description} maxLength={8000} multiline onChangeText={setDescription} />
          {message && <FormMessage error message={message} />}
          <Submit label="Send query" disabled={busy} onPress={() => void submit()} />
          <Submit label="Cancel" disabled={busy} onPress={() => setModal(false)} />
        </CampusScreen>
      </Modal>
    </CampusScreen>
  );
}

function TriageForm({ query, refresh }: { query: StudentQuery; refresh: () => void }) {
  const [base, setBase] = useState(query.updated_at);
  const [status, setStatus] = useState(query.status);
  const [response, setResponse] = useState(query.staff_response ?? '');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const stale = base !== query.updated_at;

  async function save() {
    if (busy || stale) return;
    setBusy(true);
    setMessage('');
    try {
      const { data, error } = await supabase.from('student_queries').update({ status, staff_response: response.trim() || null })
        .eq('id', query.id).eq('updated_at', base).select('updated_at').maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('This query changed while you were editing.');
      setBase(data.updated_at);
    } catch (failure) { setMessage(errorMessage(failure)); }
    finally { refresh(); setBusy(false); }
  }

  return <>
    <Options label="Update status">
      {statusValues.map((value) => <Option key={value} label={statuses[value]} selected={value === status} onPress={() => setStatus(value)} />)}
    </Options>
    <Field label="Official response" value={response} onChangeText={setResponse} maxLength={8000} multiline />
    {message && <FormMessage error message={message} />}
    {stale && <Submit label="Load latest response" onPress={() => {
      setBase(query.updated_at); setStatus(query.status); setResponse(query.staff_response ?? ''); setMessage('');
    }} />}
    <Submit label="Save triage update" onPress={() => void save()} disabled={busy || stale} />
  </>;
}
