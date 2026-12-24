import React from 'react';
import { StyleSheet, Text } from 'react-native';
import { colors } from '../../constants/colors';
import { font, space } from '../../constants/layout';
import { COMMIT_HASH } from '../../constants/build';

export function CommitBadge() {
  return (
    <Text style={styles.text} numberOfLines={1}>
      {COMMIT_HASH}
    </Text>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: font.badge,
    fontWeight: '600',
    color: colors.textDim,
    fontVariant: ['tabular-nums'],
    marginRight: space.lg,
  },
});
