import * as Haptics from 'expo-haptics';
import React, { useRef } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { colors, radius, space } from '@chaloride/shared';
import { Icon, T } from './ui';

/** Digit boxes over one hidden input (works with SMS autofill). 6 boxes for login OTP, 4 for ride PIN (fix 9). */
export function DigitBoxes({ value, onChange, length, autoFocus = true, secure = false }: { value: string; onChange: (v: string) => void; length: 4 | 6; autoFocus?: boolean; secure?: boolean }) {
  const ref = useRef<React.ComponentRef<typeof TextInput>>(null);
  return (
    <Pressable onPress={() => ref.current?.focus()} accessibilityLabel={`${length}-digit code`} style={{ flexDirection: 'row', gap: space.sm, width: '100%' }}>
      {Array.from({ length }, (_, i) => {
        const ch = value[i];
        const active = i === value.length;
        return (
          // Square boxes filling the full row (fix 8).
          <View key={i} style={{ flex: 1, aspectRatio: 1, maxHeight: 72, borderRadius: radius.md, borderWidth: active ? 2 : 1, borderColor: active ? colors.primary : colors.outline, backgroundColor: colors.surfaceContainer, alignItems: 'center', justifyContent: 'center' }}>
            <T v="headlineLg">{ch ? (secure ? '•' : ch) : ''}</T>
          </View>
        );
      })}
      <TextInput
        ref={ref} value={value} autoFocus={autoFocus} keyboardType="number-pad" maxLength={length} textContentType="oneTimeCode" autoComplete="sms-otp"
        onChangeText={(v) => onChange(v.replace(/\D/g, '').slice(0, length))}
        style={{ position: 'absolute', opacity: 0, width: 1, height: 1 }}
      />
    </Pressable>
  );
}

/** On-screen keypad for the driver PIN screen (8.4): large keys, works with gloves and in sunlight. */
export function Keypad({ value, onChange, max = 4 }: { value: string; onChange: (v: string) => void; max?: number }) {
  const press = (k: string) => {
    void Haptics.selectionAsync().catch(() => {});
    if (k === 'del') onChange(value.slice(0, -1));
    else if (value.length < max) onChange(value + k);
  };
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', 'del'];
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
      {keys.map((k, i) => (
        <Pressable key={i} disabled={!k} onPress={() => press(k)} accessibilityLabel={k === 'del' ? 'Delete' : k}
          style={({ pressed }) => ({ width: '31.5%', height: 64, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: !k ? 'transparent' : pressed ? colors.primaryContainer : colors.surfaceCard, borderWidth: k ? 1 : 0, borderColor: colors.outlineVariant })}>
          {k === 'del' ? <Icon name="backspace" size={26} /> : <T v="headlineMd">{k}</T>}
        </Pressable>
      ))}
    </View>
  );
}

export function Stars({ value, onChange, size = 40 }: { value: number; onChange?: (n: number) => void; size?: number }) {
  return (
    <View style={{ flexDirection: 'row', gap: 6, justifyContent: 'center' }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange?.(n)} disabled={!onChange} accessibilityLabel={`${n} stars`} hitSlop={6}>
          <Icon name={n <= value ? 'star' : 'star-border'} size={size} color={colors.accent} />
        </Pressable>
      ))}
    </View>
  );
}

export function Stepper({ value, onChange, min = 1, max = 7 }: { value: number; onChange: (n: number) => void; min?: number; max?: number }) {
  const btn = (icon: 'remove' | 'add', next: number, disabled: boolean) => (
    <Pressable disabled={disabled} onPress={() => onChange(next)} style={{ width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: colors.outline, alignItems: 'center', justifyContent: 'center', opacity: disabled ? 0.4 : 1 }}>
      <Icon name={icon} />
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
      {btn('remove', value - 1, value <= min)}
      <T v="titleLg">{value}</T>
      {btn('add', value + 1, value >= max)}
    </View>
  );
}

export function Toggle({ value, onChange, label, body }: { value: boolean; onChange: (v: boolean) => void; label: string; body?: string }) {
  return (
    <Pressable onPress={() => onChange(!value)} accessibilityRole="switch" accessibilityState={{ checked: value }} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, paddingVertical: space.sm }}>
      <View style={{ flex: 1 }}>
        <T v="titleMd">{label}</T>
        {body ? <T color={colors.onSurfaceVariant}>{body}</T> : null}
      </View>
      <View style={{ width: 52, height: 30, borderRadius: 15, padding: 3, backgroundColor: value ? colors.success : colors.outline, alignItems: value ? 'flex-end' : 'flex-start' }}>
        <View style={{ width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' }} />
      </View>
    </Pressable>
  );
}

/** Radio-like option card (language, partner type, payment). */
export function Option({ title, body, selected, onPress, icon, badge, disabled }: { title: string; body?: string; selected: boolean; onPress: () => void; icon?: React.ComponentProps<typeof Icon>['name']; badge?: React.ReactNode; disabled?: boolean }) {
  return (
    <Pressable disabled={disabled} onPress={onPress} accessibilityRole="radio" accessibilityState={{ selected, disabled }}
      style={{ flexDirection: 'row', alignItems: 'center', gap: space.md, padding: space.md, borderRadius: radius.md, borderWidth: selected ? 2 : 1, borderColor: selected ? colors.primary : colors.outlineVariant, backgroundColor: selected ? colors.primaryContainer : colors.surfaceCard, opacity: disabled ? 0.5 : 1 }}>
      {icon ? <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.background, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} /></View> : null}
      <View style={{ flex: 1, gap: 2 }}>
        <T v="titleMd">{title}</T>
        {body ? <T color={colors.onSurfaceVariant}>{body}</T> : null}
      </View>
      {badge}
      <Icon name={selected ? 'check-circle' : 'radio-button-unchecked'} color={selected ? colors.primary : colors.outline} />
    </Pressable>
  );
}
