import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  Easing,
  ActivityIndicator,
} from 'react-native';
import { useAppTheme } from '../../../context/ThemeContext';

interface SummaryProgressCardProps {
  status: string;
  transcriptStatus?: string;
  themeColor?: string;
  onRetry?: () => void;
  errorMessage?: string;
}

interface StageDef {
  id: 1 | 2 | 3;
  label: string;
  activeText: string;
}

function resolveStage(status: string, transcriptStatus: string, elapsedSeconds: number): {
  step: 1 | 2 | 3;
  pct: number;
  stages: StageDef[];
} {
  const isDirectVideo = transcriptStatus === 'transcript_unavailable';
  const isTranscriptDone = transcriptStatus === 'completed';

  const stages: StageDef[] = [
    {
      id: 1,
      label: 'Captions & Stream',
      activeText: 'Checking subtitles and audio stream...',
    },
    {
      id: 2,
      label: isDirectVideo ? 'Direct Video AI' : 'Analyzing Claims',
      activeText: isDirectVideo
        ? 'Reading video audio & visuals directly...'
        : 'Analyzing claims, quotes, and timeline...',
    },
    {
      id: 3,
      label: 'Building Summary',
      activeText: 'Formatting key highlights & deep dive...',
    },
  ];

  if (status === 'completed') {
    return { step: 3, pct: 100, stages };
  }

  if (isTranscriptDone || isDirectVideo) {
    if (elapsedSeconds >= 8) {
      return { step: 3, pct: Math.min(92, 74 + Math.min(elapsedSeconds - 8, 9) * 2), stages };
    }
    return { step: 2, pct: Math.min(72, 48 + elapsedSeconds * 3), stages };
  }

  // Initial fetching_transcript / pending stage
  if (elapsedSeconds >= 10) {
    return { step: 2, pct: Math.min(68, 42 + Math.min(elapsedSeconds - 10, 13) * 2), stages };
  }
  return { step: 1, pct: Math.min(40, 18 + elapsedSeconds * 2), stages };
}

export const SummaryProgressCard: React.FC<SummaryProgressCardProps> = ({
  status,
  transcriptStatus = 'pending',
  themeColor = '#6C47FF',
  onRetry,
  errorMessage,
}) => {
  const { colors } = useAppTheme();
  const [elapsedSeconds, setElapsedSeconds] = useState(0);

  const progressAnim = useRef(new Animated.Value(0.18)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const pulse = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.35,
          duration: 750,
          useNativeDriver: true,
          easing: Easing.inOut(Easing.ease),
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 750,
          useNativeDriver: true,
          easing: Easing.inOut(Easing.ease),
        }),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [pulseAnim]);

  useEffect(() => {
    if (status === 'failed' || status === 'completed') {
      return;
    }
    setElapsedSeconds(0);
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [status]);

  const { step: activeStep, pct: displayPercent, stages } = resolveStage(
    status,
    transcriptStatus,
    elapsedSeconds
  );

  useEffect(() => {
    Animated.timing(progressAnim, {
      toValue: displayPercent / 100,
      duration: 500,
      useNativeDriver: false,
      easing: Easing.out(Easing.quad),
    }).start();
  }, [displayPercent, progressAnim]);

  const progressBarWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0%', '100%'],
  });

  if (status === 'failed') {
    const isQuotaError =
      typeof errorMessage === 'string' &&
      (errorMessage.toLowerCase().includes('limit') || errorMessage.toLowerCase().includes('quota'));
    return (
      <View style={[styles.card, { backgroundColor: colors.surface, borderColor: '#EF4444' }]}>
        <View style={styles.errorHeader}>
          <Text style={styles.errorIcon}>⚠️</Text>
          <View style={styles.flexOne}>
            <Text style={[styles.cardTitle, { color: '#EF4444' }]}>
              {isQuotaError ? 'Daily Limit Reached' : 'Summary Interrupted'}
            </Text>
            <Text style={[styles.cardSubtitle, { color: colors.textSecondary }]}>
              {errorMessage || 'Temporary AI service slowdown. Tap retry to finish this summary.'}
            </Text>
          </View>
        </View>

        {onRetry && (
          <TouchableOpacity
            style={[styles.retryBtn, { backgroundColor: themeColor }]}
            activeOpacity={0.8}
            onPress={onRetry}>
            <Text style={styles.retryBtnText}>Retry Summary</Text>
          </TouchableOpacity>
        )}
      </View>
    );
  }

  const currentStage = stages.find((s) => s.id === activeStep) || stages[0];

  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: `${themeColor}30` }]}>
      <View style={styles.topRow}>
        <View style={styles.liveIndicatorRow}>
          <Animated.View
            style={[styles.radarDot, { backgroundColor: themeColor, opacity: pulseAnim }]}
          />
          <Text style={[styles.liveLabel, { color: themeColor }]}>SUMMARIZING</Text>
        </View>

        <View style={styles.metaBadges}>
          <Text style={[styles.elapsedPillText, { color: colors.textMuted }]}>
            {elapsedSeconds}s
          </Text>
          <View style={[styles.percentBadge, { backgroundColor: `${themeColor}18` }]}>
            <Text style={[styles.percentText, { color: themeColor }]}>{displayPercent}%</Text>
          </View>
        </View>
      </View>

      <View style={[styles.progressBarTrack, { backgroundColor: colors.borderSubtle }]}>
        <Animated.View
          style={[
            styles.progressBarFill,
            { width: progressBarWidth, backgroundColor: themeColor },
          ]}
        />
      </View>

      <View style={styles.activeStatusRow}>
        <ActivityIndicator size="small" color={themeColor} />
        <View style={styles.flexOne}>
          <Text style={[styles.activeStageTitle, { color: colors.textPrimary }]}>
            {currentStage.label}
          </Text>
          <Text style={[styles.activeStageDesc, { color: colors.textSecondary }]} numberOfLines={1}>
            {currentStage.activeText}
          </Text>
        </View>
      </View>

      <View style={[styles.stagePillsRow, { borderTopColor: colors.borderSubtle }]}>
        {stages.map((s) => {
          const isDone = activeStep > s.id || status === 'completed';
          const isCurrent = activeStep === s.id && status !== 'completed';
          return (
            <View
              key={s.id}
              style={[
                styles.stageChip,
                {
                  backgroundColor: isCurrent
                    ? `${themeColor}18`
                    : isDone
                    ? `${themeColor}10`
                    : colors.surfaceSubtle,
                  borderColor: isCurrent ? `${themeColor}55` : 'transparent',
                },
              ]}>
              <Text
                style={[
                  styles.stageChipText,
                  {
                    color: isDone || isCurrent ? themeColor : colors.textMuted,
                    fontWeight: isCurrent ? '700' : '600',
                  },
                ]}
                numberOfLines={1}>
                {isDone ? `✓ ${s.label}` : s.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  flexOne: {
    flex: 1,
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  liveIndicatorRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  radarDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    marginRight: 7,
  },
  liveLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
  },
  metaBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  elapsedPillText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  percentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 10,
  },
  percentText: {
    fontSize: 11.5,
    fontWeight: '800',
  },
  progressBarTrack: {
    height: 5,
    borderRadius: 3,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  activeStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  activeStageTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  activeStageDesc: {
    fontSize: 12,
  },
  stagePillsRow: {
    flexDirection: 'row',
    gap: 6,
    borderTopWidth: 1,
    paddingTop: 10,
  },
  stageChip: {
    flex: 1,
    paddingVertical: 6,
    paddingHorizontal: 6,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stageChipText: {
    fontSize: 10.5,
  },
  errorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
  },
  errorIcon: {
    fontSize: 26,
    marginRight: 10,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 3,
  },
  cardSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  retryBtn: {
    paddingVertical: 11,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  retryBtnText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
});
