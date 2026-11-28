import { useCallback, useState } from 'react';
import { Switch, Text, View } from 'react-native';
import { AnnouncementCard } from '../../components/announcements/AnnouncementCard';
import { AudienceFields } from '../../components/ui/AudienceFields';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Field, FormMessage, Option, Options, Submit, formStyles } from '../../components/ui/Form';
import { catalog, errorMessage, noticeList, rows, savedIds, useCampusData } from '../../lib/campus';
import type { Audience, Profile as CampusProfile, StaffRole, UserRole } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { colors } from '../../theme/tokens';

const roleLabels: Record<UserRole, string> = {
  student: 'Student', faculty: 'Faculty', dept_coordinator: 'Department Coordinator',
  office_staff: 'Office Staff', admin: 'Administrator',
};
const live = ['announcements', 'role_requests'] as const;
const staffRoles: StaffRole[] = ['faculty', 'dept_coordinator', 'office_staff'];
const requestStatus = { pending: 'PENDING ADMIN APPROVAL', approved: 'APPROVED', rejected: 'REJECTED' } as const;

export default function Profile() {
  const { profile, refreshProfile } = useAuth();
  return profile ? <ProfileContent key={profile.id} profile={profile} refreshProfile={refreshProfile} /> : null;
}

function ProfileContent({ profile, refreshProfile }: { profile: CampusProfile; refreshProfile: () => void }) {
  const load = useCallback(async (signal: AbortSignal) => {
    const [reference, saved, notices, requests] = await Promise.all([
      catalog(signal), savedIds(profile.id, signal), noticeList(signal),
      supabase.from('role_requests').select('*').eq('user_id', profile.id)
        .order('created_at', { ascending: false }).order('id').limit(1).abortSignal(signal),
    ]);
    const ids = new Set(saved.map(({ announcement_id }) => announcement_id));
    return { ...reference, request: rows(requests)[0], saved: notices.filter(({ id }) => ids.has(id)) };
  }, [profile.id]);
  const { data, error, loading, refresh } = useCampusData(load, live);
  const [audienceDraft, setAudienceDraft] = useState<Audience | null>(null);
  const [prefDraft, setPrefDraft] = useState<Record<string, boolean> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);
  const [requestedRole, setRequestedRole] = useState<StaffRole>('faculty');
  const [staffId, setStaffId] = useState('');
  const [designation, setDesignation] = useState('');
  const [department, setDepartment] = useState<string | null>(profile.department_id);
  const preferences = prefDraft ?? profile.notification_prefs;
  const audience = audienceDraft ?? profile;

  async function perform(action: () => Promise<void>, confirmation = '') {
    if (busy) return;
    setBusy(true); setMessage(''); setSuccess(false);
    try { await action(); setSuccess(true); setMessage(confirmation); }
    catch (failure) { setMessage(errorMessage(failure)); }
    finally { setBusy(false); }
  }

  return (
    <CampusScreen title="Profile">
      <View style={formStyles.panel}>
        <Text style={formStyles.subheading}>{profile.full_name}</Text>
        <Text style={formStyles.body}>{profile.email}</Text>
        <Text style={formStyles.label}>{roleLabels[profile.role]}</Text>
        {!profile.is_verified && profile.role !== 'student' && <FormMessage message="Pending Admin Verification" />}
      </View>
      {loading && <SkeletonCards />}
      {error && <FormMessage message={error} error />}
      {data && <>
        {(profile.role === 'student' || data.request) && <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Faculty &amp; Office Staff Access</Text>
          {data.request && <FormMessage
            message={roleLabels[data.request.requested_role] + ' · ' + requestStatus[data.request.status]} />}
          {profile.role === 'student' && data.request?.status !== 'pending' && <>
            <Options label="Requested role">
              {staffRoles.map((role) => <Option key={role} label={roleLabels[role]}
                selected={role === requestedRole} onPress={() => setRequestedRole(role)} />)}
            </Options>
            <Field label="Institutional Staff/Faculty ID" value={staffId} onChangeText={setStaffId}
              maxLength={160} editable={!busy} />
            <Field label="Designation" value={designation} onChangeText={setDesignation}
              maxLength={160} editable={!busy} />
            <Options label="Department">
              {data.departments.map(({ id, name }) => <Option key={id} label={name}
                selected={id === department} onPress={() => setDepartment(id)} />)}
            </Options>
            <Submit label="Submit role request" disabled={busy || !staffId.trim() || !designation.trim() || !department}
              onPress={() => void perform(async () => {
                if (!department) return;
                const { error: failure } = await supabase.from('role_requests').insert({
                  user_id: profile.id, requested_role: requestedRole, staff_id: staffId.trim(),
                  designation: designation.trim(), department_id: department,
                });
                refresh();
                if (failure?.code === '23505') throw new Error('You already have a pending role request.');
                if (failure) throw failure;
                setStaffId('');
                setDesignation('');
              }, 'Role request submitted.')} />
          </>}
        </View>}
        <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Academic filters</Text>
          <AudienceFields audience={audience} departments={data.departments} courses={data.courses}
            lockDepartment={profile.role !== 'student' && profile.role !== 'admin'} onChange={(value) => setAudienceDraft({
              department_id: value.department_id, course_id: value.course_id, year: value.year, semester: value.semester,
            })} />
          <Text style={formStyles.subheading}>Notification preferences</Text>
          {data.categories.map(({ slug, name }) => <View key={slug} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', minHeight: 44 }}>
            <Text style={formStyles.label}>{name}</Text>
            <Switch accessibilityLabel={name + ' notifications'} disabled={busy} value={preferences[slug] ?? true}
              trackColor={{ true: colors.brandPrimary }} onValueChange={(enabled) => setPrefDraft({ ...preferences, [slug]: enabled })} />
          </View>)}
          <Submit label="Save preferences" disabled={busy || (!audienceDraft && !prefDraft)} onPress={() => void perform(async () => {
            const { error: failure } = await supabase.from('profiles').update({
              ...audienceDraft, ...(prefDraft ? { notification_prefs: prefDraft } : {}),
            }).eq('id', profile.id);
            if (failure) throw failure;
            refreshProfile();
          }, 'Preferences saved.')} />
        </View>
        <Text style={formStyles.subheading}>Saved deadlines</Text>
        {!data.saved.length && <FormMessage message="No saved deadlines yet." />}
        {data.saved.map((notice) => <AnnouncementCard key={notice.id} notice={notice}
          category={data.categories.find(({ id }) => id === notice.category_id)?.name} />)}
      </>}
      {message && <FormMessage message={message} error={!success} />}
      <Submit label="Sign out" disabled={busy} onPress={() => void perform(async () => {
        const { error: failure } = await supabase.auth.signOut({ scope: 'local' });
        if (failure) throw failure;
      })} />
    </CampusScreen>
  );
}
