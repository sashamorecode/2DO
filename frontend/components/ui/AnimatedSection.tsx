import React from 'react';
import Animated from 'react-native-reanimated';
import { disclosureExit, gentleExit, gentleLayout, listLayout } from '../../constants/motion';
import { useReducedMotion } from '../../hooks/useReducedMotion';
import { SectionHeader } from './SectionHeader';
import { space } from '../../constants/layout';

export function AnimatedSection({ title, count, children }: { title: string; count?: number; children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <Animated.View
      collapsable={false}
      layout={reduced ? gentleLayout : listLayout}
      exiting={reduced ? gentleExit : disclosureExit}
      style={{ marginBottom: space.sm }}
    >
      <SectionHeader title={title} count={count} />
      {children}
    </Animated.View>
  );
}
