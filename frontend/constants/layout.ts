// The only values for shape, rhythm and type. Pick by role rather than adding a
// number: tests/ui-scale.test.mjs fails on raw ones.
export const space = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

// xs: tick boxes. sm: anything nested in a card or control. md: cards, inputs,
// buttons. lg: dialogs. pill: chips, badges and circles.
export const radius = { xs: 6, sm: 8, md: 12, lg: 16, pill: 999 } as const;

// md: main buttons and inputs. sm: everything else you tap. chip: choices drawn
// smaller, which must add hitSlop to reach 44.
export const control = { chip: 36, sm: 44, md: 48 } as const;

export const font = {
  badge: 11, caption: 12, label: 13, body: 14, title: 16, heading: 18, display: 24, hero: 32,
} as const;

export const icon = { xs: 12, sm: 16, md: 20, lg: 24, xl: 32 } as const;

export const avatar = { sm: 24, md: 36, lg: 48 } as const;
