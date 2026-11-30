import { useCallback, useState } from 'react';
import { StyleSheet, Switch, Text, View } from 'react-native';

import { AnnouncementCard } from '../../components/announcements/AnnouncementCard';
import { CampusScreen } from '../../components/ui/CampusScreen';
import { Avatar } from '../../components/ui/Content';
import { FormMessage, Submit, formStyles } from '../../components/ui/Form';
import { SkeletonCards } from '../../components/ui/Skeleton';
import { catalog, errorMessage, noticeList, savedIds, useCampusData, yearLabel } from '../../lib/campus';
import type { Profile as CampusProfile, UserRole } from '../../lib/database.types';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../providers/AuthProvider';
import { colors, layout, spacing, typography } from '../../theme/tokens';

const roleLabels: Record<UserRole, string> = {
  student: 'Student',
  faculty: 'Faculty Member',
  dept_coordinator: 'Department Coordinator',
  office_staff: 'Office Staff',
  admin: 'System Administrator',
};

const live = ['announcements'] as const;

export default function Profile() {
  const { profile, refreshProfile } = useAuth();
  return profile ? <ProfileContent key={profile.id} profile={profile} refreshProfile={refreshProfile} /> : null;
}

function ProfileContent({ profile, refreshProfile }: { profile: CampusProfile; refreshProfile: () => void }) {
  const load = useCallback(async (signal: AbortSignal) => {
    const [reference, saved, notices] = await Promise.all([
      catalog(signal),
      savedIds(profile.id, signal),
      noticeList(signal),
    ]);
    const ids = new Set(saved.map(({ announcement_id }) => announcement_id));
    return {
      ...reference,
      saved: notices.filter(({ id }) => ids.has(id)),
    };
  }, [profile.id]);

  const { data, error, loading } = useCampusData(load, live);
  const [prefDraft, setPrefDraft] = useState<Record<string, boolean> | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [success, setSuccess] = useState(false);

  const preferences = prefDraft ?? profile.notification_prefs;
  const courseName = profile.course_id
    ? data?.courses.find((c) => c.id === profile.course_id)?.name ?? 'Course Enrolled'
    : null;

  async function perform(action: () => Promise<void>, confirmation = '') {
    if (busy) return;
    setBusy(true);
    setMessage('');
    setSuccess(false);
    try {
      await action();
      setSuccess(true);
      setMessage(confirmation);
    } catch (failure) {
      setMessage(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  }

  return (
    <CampusScreen title="Profile">
      {/* 1. Essential User Info Card */}
      <View style={formStyles.panel}>
        <View style={styles.headerBadgeRow}>
          <Text style={styles.roleBadge}>{roleLabels[profile.role].toUpperCase()}</Text>
          <Text style={styles.verifiedBadge}>
            {profile.is_verified ? 'VERIFIED' : 'PENDING VERIFICATION'}
          </Text>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Avatar name={profile.full_name} accent="teal" appearance="light" />
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={formStyles.subheading}>{profile.full_name}</Text>
            <Text style={formStyles.body}>{profile.email}</Text>
          </View>
        </View>

        <View style={styles.infoGrid}>
          <View style={styles.infoBox}>
            <Text style={styles.infoLabel}>INSTITUTIONAL ID</Text>
            <Text style={styles.infoValue}>
              {profile.institutional_id ?? `USR-${profile.id.slice(0, 8).toUpperCase()}`}
            </Text>
          </View>

          {profile.role === 'student' && (
            <>
              {profile.roll_number ? (
                <View style={styles.infoBox}>
                  <Text style={styles.infoLabel}>ROLL NUMBER</Text>
                  <Text style={styles.infoValue}>{profile.roll_number}</Text>
                </View>
              ) : null}

              {courseName ? (
                <View style={styles.infoBox}>
                  <Text style={styles.infoLabel}>COURSE</Text>
                  <Text style={styles.infoValue}>{courseName}</Text>
                </View>
              ) : null}

              {profile.year ? (
                <View style={styles.infoBox}>
                  <Text style={styles.infoLabel}>ACADEMIC YEAR</Text>
                  <Text style={styles.infoValue}>{yearLabel(profile.year)}</Text>
                </View>
              ) : null}

              {profile.semester ? (
                <View style={styles.infoBox}>
                  <Text style={styles.infoLabel}>CURRENT SEMESTER</Text>
                  <Text style={styles.infoValue}>Semester {profile.semester}</Text>
                </View>
              ) : null}
            </>
          )}

          {profile.role !== 'student' && profile.designation ? (
            <View style={styles.infoBox}>
              <Text style={styles.infoLabel}>DESIGNATION</Text>
              <Text style={styles.infoValue}>{profile.designation}</Text>
            </View>
          ) : null}
        </View>
      </View>

      {loading && <SkeletonCards />}
      {error && <FormMessage message={error} error />}

      {/* 2. Notification Preferences (Clean toggle switch) */}
      {data && (
        <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Notification Preferences</Text>
          <Text style={formStyles.body}>Choose which category alerts appear in your feed and calendar.</Text>

          {data.categories.map(({ slug, name }) => (
            <View key={slug} style={styles.prefRow}>
              <Text style={formStyles.label}>{name}</Text>
              <Switch
                accessibilityLabel={name + ' notifications'}
                disabled={busy}
                value={preferences[slug] ?? true}
                trackColor={{ false: colors.controlBorder, true: colors.selection }}
                thumbColor={colors.inkPrimary}
                ios_backgroundColor={colors.controlBorder}
                onValueChange={(enabled) => setPrefDraft({ ...preferences, [slug]: enabled })}
              />
            </View>
          ))}

          {prefDraft && (
            <Submit
              label={busy ? 'Saving…' : 'Save Notification Preferences'}
              disabled={busy}
              onPress={() => void perform(async () => {
                const { error: failure } = await supabase
                  .from('profiles')
                  .update({ notification_prefs: prefDraft })
                  .eq('id', profile.id);
                if (failure) throw failure;
                refreshProfile();
              }, 'Preferences saved.')}
            />
          )}
        </View>
      )}

      {/* 3. Saved Deadlines Section */}
      {data && (
        <View style={formStyles.panel}>
          <Text style={formStyles.subheading}>Saved Deadlines ({data.saved.length})</Text>
          {!data.saved.length && (
            <Text style={[formStyles.body, { fontStyle: 'italic', color: colors.inkSecondary }]}>
              No saved deadlines yet. Bookmark deadlines from your feed to keep track of them here.
            </Text>
          )}
          {data.saved.map((notice) => (
            <AnnouncementCard
              key={notice.id}
              notice={notice}
              category={data.categories.find(({ id }) => id === notice.category_id)?.name}
            />
          ))}
        </View>
      )}

      {message && <FormMessage message={message} error={!success} />}

      {/* 4. Sign Out */}
      <Submit
        label={busy ? 'Signing out…' : 'Sign out'}
        disabled={busy}
        onPress={() => void perform(async () => {
          const { error: failure } = await supabase.auth.signOut({ scope: 'local' });
          if (failure) throw failure;
        })}
      />
    </CampusScreen>
  );
}

const styles = StyleSheet.create({
  headerBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    marginBottom: 4,
  },
  roleBadge: {
    fontFamily: typography.heading,
    fontSize: 11,
    color: colors.inkPrimary,
    backgroundColor: colors.pastelPeriwinkle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.pillRadius,
  },
  verifiedBadge: {
    fontFamily: typography.heading,
    fontSize: 11,
    color: colors.inkSecondary,
    backgroundColor: colors.bgSubtle,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: layout.pillRadius,
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.xs,
    marginTop: spacing.sm,
  },
  infoBox: {
    backgroundColor: colors.bgSubtle,
    borderRadius: layout.controlRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: 8,
    minWidth: 140,
    flex: 1,
    gap: 2,
  },
  infoLabel: {
    fontFamily: typography.metadata,
    fontSize: 11,
    color: colors.inkSecondary,
    letterSpacing: 0.5,
  },
  infoValue: {
    fontFamily: typography.heading,
    fontSize: 14,
    color: colors.inkPrimary,
  },
  prefRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    minHeight: 44,
  },
});
