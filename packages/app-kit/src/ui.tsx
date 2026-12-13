import { MaterialIcons } from '@expo/vector-icons';
import React from 'react';
import {
  ActivityIndicator, Pressable, ScrollView, StyleSheet, Text as RNText, TextInput, View,
  type StyleProp, type TextInputProps, type TextStyle, type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ApiError, colors, radius, space, touchTarget, type } from '@chaloride/shared';
import { useApp } from './context';

export type IconName = React.ComponentProps<typeof MaterialIcons>['name'];
export const Icon = ({ name, size = 22, color = colors.primary, style }: { name: IconName; size?: number; color?: string; style?: StyleProp<TextStyle> }) => (
  <MaterialIcons name={name} size={size} color={color} style={style} />
);

type Variant = keyof typeof type;
const FAMILY: Record<'en' | 'te' | 'hi', Record<string, string>> = {
  en: { '400': 'Inter_400Regular', '600': 'Inter_600SemiBold', '700': 'Inter_700Bold' },
  te: { '400': 'NotoSansTelugu_400Regular', '600': 'NotoSansTelugu_600SemiBold', '700': 'NotoSansTelugu_700Bold' },
  hi: { '400': 'NotoSansDevanagari_400Regular', '600': 'NotoSansDevanagari_600SemiBold', '700': 'NotoSansDevanagari_700Bold' },
};

export function T({ v = 'bodyMd', color = colors.onSurface, style, children, numberOfLines, center }: { v?: Variant; color?: string; style?: StyleProp<TextStyle>; children: React.ReactNode; numberOfLines?: number; center?: boolean }) {
  const { lang } = useApp();
  const t = type[v];
  const fontFamily = FAMILY[lang ?? 'en'][t.fontWeight] ?? FAMILY.en['400'];
  // Non-Latin scripts need more line height.
  const lh = lang && lang !== 'en' ? Math.round(t.lineHeight * 1.25) : t.lineHeight;
  return (
    <RNText numberOfLines={numberOfLines} style={[{ fontSize: t.fontSize, lineHeight: lh, letterSpacing: t.letterSpacing, color, fontFamily, fontVariant: ['tabular-nums'] }, center && { textAlign: 'center' }, style]}>
      {children}
    </RNText>
  );
}

export function Screen({ children, scroll = true, padded = true, footer, style, edges }: { children: React.ReactNode; scroll?: boolean; padded?: boolean; footer?: React.ReactNode; style?: StyleProp<ViewStyle>; edges?: Array<'top' | 'bottom'> }) {
  const inner = padded ? { padding: space.page, gap: space.md } : undefined;
  return (
    <SafeAreaView edges={edges ?? ['top', 'bottom']} style={[{ flex: 1, backgroundColor: colors.background }, style]}>
      {scroll ? <ScrollView contentContainerStyle={[inner, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled">{children}</ScrollView> : <View style={[{ flex: 1 }, inner]}>{children}</View>}
      {footer ? <View style={s.footer}>{footer}</View> : null}
    </SafeAreaView>
  );
}

export function AppBar({ title, onBack, right }: { title: string; onBack?: () => void; right?: React.ReactNode }) {
  return (
    <View style={s.appbar}>
      {onBack ? <Pressable accessibilityRole="button" accessibilityLabel="Back" hitSlop={12} onPress={onBack} style={s.iconBtn}><Icon name="arrow-back" /></Pressable> : <View style={{ width: 8 }} />}
      <T v="titleLg" style={{ flex: 1 }} numberOfLines={1}>{title}</T>
      {right}
    </View>
  );
}

type BtnKind = 'primary' | 'accent' | 'outline' | 'danger' | 'ghost' | 'success';
export function Button({ title, onPress, kind = 'primary', icon, disabled, loading, style, small }: { title: string; onPress?: () => void; kind?: BtnKind; icon?: IconName; disabled?: boolean; loading?: boolean; style?: StyleProp<ViewStyle>; small?: boolean }) {
  const bg = { primary: colors.primary, accent: colors.accent, outline: colors.background, danger: colors.danger, ghost: 'transparent', success: colors.success }[kind];
  const fg = { primary: colors.onPrimary, accent: colors.onAccent, outline: colors.primary, danger: colors.onDanger, ghost: colors.primary, success: colors.onSuccess }[kind];
  return (
    <Pressable accessibilityRole="button" disabled={disabled || loading} onPress={onPress}
      style={({ pressed }) => [s.btn, small && { minHeight: 40, paddingHorizontal: space.md }, { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        kind === 'outline' && { borderWidth: 1, borderColor: colors.outline }, style]}>
      {loading ? <ActivityIndicator color={fg} /> : (
        <>
          {icon ? <Icon name={icon} color={fg} size={20} /> : null}
          <T v="labelLg" color={fg} style={{ fontSize: small ? 14 : 16 }}>{title}</T>
        </>
      )}
    </Pressable>
  );
}

export function Card({ children, style, onPress }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void }) {
  const body = <View style={[s.card, style]}>{children}</View>;
  return onPress ? <Pressable onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>{body}</Pressable> : body;
}

export function Input({ label, hint, error, prefix, style, ...rest }: TextInputProps & { label?: string; hint?: string; error?: string | null; prefix?: string }) {
  return (
    <View style={{ gap: 6 }}>
      {label ? <T v="labelMd" color={colors.onSurfaceVariant}>{label}</T> : null}
      <View style={[s.input, error ? { borderColor: colors.danger } : null]}>
        {prefix ? <T v="titleMd" style={{ marginRight: 8 }}>{prefix}</T> : null}
        <TextInput placeholderTextColor={colors.onSurfaceVariant} style={[{ flex: 1, fontSize: 16, color: colors.onSurface, minHeight: touchTarget }, style]} {...rest} />
      </View>
      {error ? <T v="labelMd" color={colors.danger}>{error}</T> : hint ? <T v="labelMd" color={colors.onSurfaceVariant}>{hint}</T> : null}
    </View>
  );
}

export function Chip({ label, active, onPress, icon }: { label: string; active?: boolean; onPress?: () => void; icon?: IconName }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected: !!active }} onPress={onPress}
      style={[s.chip, active ? { backgroundColor: colors.primary, borderColor: colors.primary } : null]}>
      {icon ? <Icon name={icon} size={16} color={active ? colors.onPrimary : colors.primary} /> : null}
      <T v="labelLg" color={active ? colors.onPrimary : colors.primary}>{label}</T>
    </Pressable>
  );
}

export function Badge({ label, tone = 'neutral' }: { label: string; tone?: 'neutral' | 'success' | 'danger' | 'accent' | 'primary' }) {
  const m = {
    neutral: [colors.surfaceContainer, colors.onSurfaceVariant], success: [colors.successContainer, colors.onSuccessContainer],
    danger: [colors.dangerContainer, colors.onDangerContainer], accent: [colors.accentContainer, colors.onAccentContainer], primary: [colors.primaryContainer, colors.onPrimaryContainer],
  }[tone];
  return <View style={[s.badge, { backgroundColor: m[0] }]}><T v="labelSm" color={m[1]}>{label}</T></View>;
}

export function Row({ icon, title, subtitle, right, onPress, danger }: { icon?: IconName; title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} disabled={!onPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: colors.surfaceContainer }]}>
      {icon ? <Icon name={icon} color={danger ? colors.danger : colors.primary} /> : null}
      <View style={{ flex: 1 }}>
        <T v="titleMd" color={danger ? colors.danger : colors.onSurface}>{title}</T>
        {subtitle ? <T v="bodyMd" color={colors.onSurfaceVariant}>{subtitle}</T> : null}
      </View>
      {right ?? (onPress ? <Icon name="chevron-right" color={colors.onSurfaceVariant} /> : null)}
    </Pressable>
  );
}

export const Divider = () => <View style={{ height: 1, backgroundColor: colors.outlineVariant }} />;
export const Spacer = ({ h = space.md }: { h?: number }) => <View style={{ height: h }} />;

export function KV({ k, v, bold, color }: { k: string; v: string; bold?: boolean; color?: string }) {
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 4, gap: 12 }}>
      <T v={bold ? 'titleMd' : 'bodyMd'} color={color ?? (bold ? colors.onSurface : colors.onSurfaceVariant)} style={{ flex: 1 }}>{k}</T>
      <T v={bold ? 'titleMd' : 'bodyMd'} color={color}>{v}</T>
    </View>
  );
}

/* ---------- empty / loading / error / offline states ---------- */
export function Loading({ label }: { label?: string }) {
  const { t } = useApp();
  return <View style={s.center}><ActivityIndicator size="large" color={colors.primary} /><T color={colors.onSurfaceVariant}>{label ?? t('common.loading')}</T></View>;
}

export function Empty({ icon = 'inbox', title, body, action }: { icon?: IconName; title: string; body?: string; action?: React.ReactNode }) {
  return (
    <View style={[s.center, { paddingVertical: space.section }]}>
      <View style={s.emptyIcon}><Icon name={icon} size={32} /></View>
      <T v="titleLg" center>{title}</T>
      {body ? <T center color={colors.onSurfaceVariant}>{body}</T> : null}
      {action}
    </View>
  );
}

export function ErrorView({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useApp();
  const offline = error instanceof ApiError && error.code === 'OFFLINE';
  return (
    <Empty icon={offline ? 'wifi-off' : 'error-outline'} title={offline ? t('states.offlineTitle') : t('states.errorTitle')}
      body={offline ? t('states.offlineBody') : error instanceof ApiError ? error.message : t('states.errorBody')}
      action={onRetry ? <Button title={t('common.retry')} kind="outline" onPress={onRetry} /> : undefined} />
  );
}

export function OfflineBanner({ error }: { error: unknown }) {
  const { t } = useApp();
  if (!(error instanceof ApiError && error.code === 'OFFLINE')) return null;
  return <View style={s.offline}><Icon name="wifi-off" size={18} color={colors.onDangerContainer} /><T v="labelMd" color={colors.onDangerContainer}>{t('states.offlineTitle')}</T></View>;
}

export function BetaBanner() {
  const { t } = useApp();
  return <View style={s.beta}><T v="labelSm" color={colors.onAccentContainer} center>{t('brand.betaBanner')}</T></View>;
}

/** Message from any thrown error, for Alert dialogs. */
export function errMsg(e: unknown, fallback = 'Something went wrong'): string {
  return e instanceof ApiError ? e.message : e instanceof Error ? e.message : fallback;
}

export const s = StyleSheet.create({
  footer: { padding: space.page, borderTopWidth: 1, borderTopColor: colors.outlineVariant, backgroundColor: colors.background, gap: space.sm },
  appbar: { height: 64, flexDirection: 'row', alignItems: 'center', gap: space.sm, paddingHorizontal: space.sm, backgroundColor: colors.background, borderBottomWidth: 1, borderBottomColor: colors.outlineVariant },
  iconBtn: { width: touchTarget, height: touchTarget, alignItems: 'center', justifyContent: 'center' },
  btn: { minHeight: touchTarget + 4, borderRadius: radius.md, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.sm, paddingHorizontal: space.lg },
  card: { backgroundColor: colors.surfaceCard, borderRadius: radius.md, borderWidth: 1, borderColor: colors.outlineVariant, padding: space.md, gap: space.sm },
  input: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: colors.outline, borderRadius: radius.md, paddingHorizontal: space.md, backgroundColor: colors.surfaceContainer },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: space.md, minHeight: 40, borderRadius: radius.full, borderWidth: 1, borderColor: colors.outline, backgroundColor: colors.background },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.full, alignSelf: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.md, paddingHorizontal: space.sm, minHeight: touchTarget + 8 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: space.md, padding: space.lg },
  emptyIcon: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.primaryContainer, alignItems: 'center', justifyContent: 'center' },
  offline: { flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center', padding: 8, backgroundColor: colors.dangerContainer },
  beta: { paddingVertical: 4, paddingHorizontal: space.md, backgroundColor: colors.accentContainer },
});
