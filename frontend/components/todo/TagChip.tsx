import React from 'react';
import { Text, View, StyleSheet } from 'react-native';
import { tint } from '../../constants/colors';
import { font, radius, space } from '../../constants/layout';
import { Tag } from '../../services/tags.api';

interface Props {
  tag: Tag;
}

export function TagChip({ tag }: Props) {
  return (
    <View style={[styles.chip, tint(tag.color)]}>
      <Text style={[styles.text, { color: tag.color }]} numberOfLines={1}>
        {tag.name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.sm,
    paddingVertical: space.xxs,
    maxWidth: 140,
  },
  text: {
    fontSize: font.badge,
    fontWeight: '700',
  },
});
