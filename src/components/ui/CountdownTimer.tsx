import { useEffect, useState } from 'react';
import { Clock } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import { colors, layout, spacing, statusColors, typography } from '../../theme/tokens';

function calculateTimeLeft(targetDate: string): {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isExpired: boolean;
} {
  const target = new Date(targetDate).getTime();
  const now = Date.now();
  const diff = target - now;

  if (diff <= 0 || isNaN(target)) {
    return { totalMs: 0, days: 0, hours: 0, minutes: 0, seconds: 0, isExpired: true };
  }

  const seconds = Math.floor((diff / 1000) % 60);
  const minutes = Math.floor((diff / 1000 / 60) % 60);
  const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
  const days = Math.floor(diff / (1000 * 60 * 60 * 24));

  return { totalMs: diff, days, hours, minutes, seconds, isExpired: false };
}

export function CountdownTimer({
  deadlineAt,
  label = 'Deadline Countdown',
  compact = false,
}: {
  deadlineAt: string | null | undefined;
  label?: string;
  compact?: boolean;
}) {
  const [timeLeft, setTimeLeft] = useState(() =>
    deadlineAt ? calculateTimeLeft(deadlineAt) : null,
  );

  useEffect(() => {
    if (!deadlineAt) return;
    // Initial run
    setTimeLeft(calculateTimeLeft(deadlineAt));

    const interval = setInterval(() => {
      const next = calculateTimeLeft(deadlineAt);
      setTimeLeft(next);
      if (next.isExpired) {
        clearInterval(interval);
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [deadlineAt]);

  if (!deadlineAt || !timeLeft) return null;

  if (timeLeft.isExpired) {
    return (
      <View style={[styles.container, styles.expiredContainer, compact && styles.compactContainer]}>
        <Clock size={compact ? 12 : 14} color={statusColors.expired.text} />
        <Text style={[styles.expiredText, compact && styles.compactText]}>
          Deadline Expired
        </Text>
      </View>
    );
  }

  // Choose styling depending on urgency (< 24 hours = urgent red/orange highlight)
  const isUrgent = timeLeft.days === 0 && timeLeft.hours < 24;

  const formattedTime = timeLeft.days > 0
    ? `${timeLeft.days}d ${timeLeft.hours}h ${timeLeft.minutes}m ${timeLeft.seconds}s`
    : `${timeLeft.hours}h ${timeLeft.minutes}m ${timeLeft.seconds}s`;

  if (compact) {
    return (
      <View style={[styles.compactContainer, isUrgent ? styles.urgentCompact : styles.normalCompact]}>
        <Clock size={12} color={isUrgent ? statusColors.expired.text : colors.brandPrimary} />
        <Text style={[styles.compactText, isUrgent && { color: statusColors.expired.text, fontWeight: '700' }]}>
          {formattedTime} left
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, isUrgent ? styles.urgentContainer : styles.normalContainer]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <Clock size={15} color={isUrgent ? statusColors.expired.text : colors.brandPrimary} />
        <Text style={[styles.label, isUrgent && { color: statusColors.expired.text }]}>{label}</Text>
      </View>
      <View style={styles.blocksRow}>
        {timeLeft.days > 0 ? (
          <View style={styles.timeBlock}>
            <Text style={styles.blockNum}>{timeLeft.days}</Text>
            <Text style={styles.blockUnit}>days</Text>
          </View>
        ) : null}
        <View style={styles.timeBlock}>
          <Text style={styles.blockNum}>{String(timeLeft.hours).padStart(2, '0')}</Text>
          <Text style={styles.blockUnit}>hrs</Text>
        </View>
        <Text style={styles.colon}>:</Text>
        <View style={styles.timeBlock}>
          <Text style={styles.blockNum}>{String(timeLeft.minutes).padStart(2, '0')}</Text>
          <Text style={styles.blockUnit}>min</Text>
        </View>
        <Text style={styles.colon}>:</Text>
        <View style={styles.timeBlock}>
          <Text style={styles.blockNum}>{String(timeLeft.seconds).padStart(2, '0')}</Text>
          <Text style={styles.blockUnit}>sec</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: layout.controlRadius,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    gap: 4,
    marginVertical: 4,
  },
  normalContainer: {
    backgroundColor: colors.pastelMint,
    borderWidth: 1,
    borderColor: colors.controlBorder,
  },
  urgentContainer: {
    backgroundColor: statusColors.expired.background,
    borderWidth: 1,
    borderColor: statusColors.expired.text + '30',
  },
  expiredContainer: {
    backgroundColor: colors.bgSubtle,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  label: {
    fontFamily: typography.heading,
    fontSize: 12,
    color: colors.inkPrimary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  blocksRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  timeBlock: {
    backgroundColor: colors.bgSurface,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    alignItems: 'center',
    minWidth: 38,
  },
  blockNum: {
    fontFamily: typography.heading,
    fontSize: 15,
    color: colors.inkPrimary,
  },
  blockUnit: {
    fontFamily: typography.metadata,
    fontSize: 10,
    color: colors.inkSecondary,
    textTransform: 'lowercase',
  },
  colon: {
    fontFamily: typography.heading,
    fontSize: 14,
    color: colors.inkSecondary,
    marginTop: -4,
  },
  expiredText: {
    fontFamily: typography.heading,
    fontSize: 12,
    color: statusColors.expired.text,
  },
  compactContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: layout.pillRadius,
    paddingHorizontal: 10,
    paddingVertical: 3,
    alignSelf: 'flex-start',
  },
  normalCompact: {
    backgroundColor: colors.pastelMint,
  },
  urgentCompact: {
    backgroundColor: statusColors.expired.background,
  },
  compactText: {
    fontFamily: typography.medium,
    fontSize: 12,
    color: colors.inkPrimary,
  },
});
