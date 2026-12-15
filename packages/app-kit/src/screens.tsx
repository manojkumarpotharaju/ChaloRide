import * as Device from 'expo-device';
import Constants from 'expo-constants';
import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, FlatList, KeyboardAvoidingView, Platform, Pressable, TextInput, View } from 'react-native';
import { normalizeIndianPhone } from '@chaloride/core';
import { colors, formatDate, formatTime, radius, space, SYNTHETIC_PHONE_INPUT, type Lang, type OtpStartRes, type OtpVerifyRes } from '@chaloride/shared';
import { useApp, usePoll } from './context';
import { DigitBoxes, Option, Stars } from './inputs';
import { AppBar, Badge, Button, Card, Chip, Empty, ErrorView, errMsg, Icon, Input, Loading, Row, Screen, T } from './ui';

/* ---------------- 1.1 language ---------------- */
export function LanguageScreen({ onDone }: { onDone: () => void }) {
  const { t, lang, setLang } = useApp();
  const [sel, setSel] = useState<Lang>(lang ?? 'en');
  const label = { en: t('language.en'), te: t('language.te'), hi: t('language.hi') };
  return (
    <Screen footer={<Button title={t('language.continueIn', { lang: label[sel] })} onPress={async () => { await setLang(sel); onDone(); }} />}>
      <View style={{ alignItems: 'center', gap: space.sm, paddingVertical: space.xl }}>
        <View style={{ width: 72, height: 72, borderRadius: radius.lg, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Icon name="directions-car" size={40} color={colors.accent} /></View>
        <T v="headlineLg">ChaloRide</T>
        <T color={colors.onSurfaceVariant} center>{t('brand.tagline')}</T>
      </View>
      <T v="titleLg">{t('language.title')}</T>
      <T color={colors.onSurfaceVariant}>{t('language.subtitle')}</T>
      {(['en', 'te', 'hi'] as const).map((l) => (
        <Option key={l} title={label[l]} selected={sel === l} onPress={() => { setSel(l); void setLang(l); }} icon="translate" />
      ))}
      <T v="labelMd" color={colors.onSurfaceVariant} center>{t('brand.madeIn')}</T>
    </Screen>
  );
}

/* ---------------- 1.2 / 7.1 sign-in (email code, or on-screen phone code in synthetic/dev builds) ---------------- */
export type LoginChallenge = OtpStartRes & { phone: string; email?: string };
const loginMethod = (): 'email' | 'phone' =>
  process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY !== 'true' && process.env.EXPO_PUBLIC_LOGIN_METHOD === 'email' ? 'email' : 'phone';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function PhoneScreen({ app, onCode, onBack }: { app: 'user' | 'partner'; onCode: (r: LoginChallenge) => void; onBack?: () => void }) {
  const { t, api, lang } = useApp();
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const syntheticOnly = process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY === 'true';
  const byEmail = loginMethod() === 'email';
  const phoneValid = syntheticOnly ? phone.trim() === SYNTHETIC_PHONE_INPUT : !!normalizeIndianPhone(phone);
  const valid = phoneValid && (!byEmail || EMAIL_RE.test(email.trim()));
  const send = async () => {
    setBusy(true); setErr(null);
    try {
      if (byEmail) {
        const e = email.trim().toLowerCase();
        const r = await api.post<OtpStartRes>('/auth/email/start', { email: e, phone, app, lang: lang ?? 'en' });
        onCode({ ...r, phone: normalizeIndianPhone(phone)!, email: e });
      } else {
        const r = await api.post<OtpStartRes>('/auth/otp/start', { phone, app });
        onCode({ ...r, phone: syntheticOnly ? SYNTHETIC_PHONE_INPUT : normalizeIndianPhone(phone)! });
      }
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  };
  const subtitle = syntheticOnly ? t('deployment.syntheticPhoneHint') : byEmail ? t('auth.emailSubtitle') : t('auth.phoneSubtitle');
  const title = byEmail ? t('auth.emailTitle') : app === 'partner' ? t('auth.partnerSubtitle') : t('auth.phoneTitle');
  return (
    <Screen footer={<><Button title={t('auth.sendCode')} disabled={!valid} loading={busy} onPress={send} /><T v="labelMd" color={colors.onSurfaceVariant} center>{t('auth.terms')}</T></>}>
      {onBack ? <AppBar title="" onBack={onBack} /> : null}
      {app === 'partner' ? (
        <Card style={{ backgroundColor: colors.primary }}>
          <T v="headlineMd" color={colors.onPrimary}>{t('auth.partnerTitle')}</T>
          <View style={{ backgroundColor: colors.accent, borderRadius: radius.full, paddingHorizontal: 12, paddingVertical: 4, alignSelf: 'flex-start' }}><T v="labelMd" color={colors.onAccent}>{t('auth.partnerPerk')}</T></View>
        </Card>
      ) : null}
      <T v="headlineMd">{title}</T>
      <T color={colors.onSurfaceVariant}>{subtitle}</T>
      {byEmail ? (
        <Input label={t('auth.emailLabel')} keyboardType="email-address" autoCapitalize="none" autoComplete="email" value={email} onChangeText={setEmail} autoFocus />
      ) : null}
      <Input label={syntheticOnly ? t('deployment.syntheticPhoneLabel') : byEmail ? t('auth.emailPhoneLabel') : t('auth.phoneLabel')} prefix={syntheticOnly ? 'TEST' : '+91'} keyboardType="phone-pad" maxLength={11} value={phone} onChangeText={setPhone} placeholder={syntheticOnly ? SYNTHETIC_PHONE_INPUT : '98765 43210'} autoFocus={!byEmail} error={err} />
    </Screen>
  );
}

/* ---------------- 1.3 / 7.1 OTP ---------------- */
export function OtpScreen({ challenge, onBack, onSignedIn }: { challenge: LoginChallenge; onBack: () => void; onSignedIn: (r: OtpVerifyRes) => void }) {
  const { t, api, signIn, app, lang } = useApp();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ch, setCh] = useState(challenge);
  const [left, setLeft] = useState(30);
  const [referral, setReferral] = useState('');
  useEffect(() => { const id = setInterval(() => setLeft((l) => Math.max(0, l - 1)), 1000); return () => clearInterval(id); }, [ch]);
  const verify = async (c = code) => {
    setBusy(true); setErr(null);
    try {
      const r = await api.post<OtpVerifyRes>('/auth/otp/verify', { challengeId: ch.challengeId, code: c, referralCode: referral || undefined });
      await signIn(r.token);
      onSignedIn(r);
    } catch (e) { setErr(errMsg(e)); setCode(''); } finally { setBusy(false); }
  };
  const resend = async () => {
    try {
      const r = ch.email
        ? await api.post<OtpStartRes>('/auth/email/start', { email: ch.email, phone: ch.phone, app, lang: lang ?? 'en' })
        : await api.post<OtpStartRes>('/auth/otp/start', { phone: ch.phone, app });
      setCh({ ...r, phone: ch.phone, email: ch.email }); setLeft(30);
    } catch (e) { setErr(errMsg(e)); }
  };
  return (
    <Screen footer={<Button title={t('auth.verify')} disabled={code.length !== 6} loading={busy} onPress={() => verify()} />}>
      <AppBar title={t('auth.otpTitle')} onBack={onBack} />
      <T color={colors.onSurfaceVariant}>{ch.email ? t('auth.emailSentTo', { email: ch.email }) : t('auth.otpSentTo', { phone: `${ch.phone.slice(0, 3)} ${ch.phone.slice(3, 8)} ${ch.phone.slice(8)}` })}</T>
      {ch.betaCode ? (
        <Card style={{ backgroundColor: colors.accentContainer, borderColor: colors.accent }}>
          <T v="titleMd" color={colors.onAccentContainer}>{t('auth.betaCodeNote', { code: ch.betaCode })}</T>
          <T v="labelMd" color={colors.onAccentContainer}>{t('auth.betaCodeHelp')}</T>
        </Card>
      ) : null}
      <DigitBoxes length={6} value={code} onChange={(v) => { setCode(v); if (v.length === 6) void verify(v); }} />
      {err ? <T color={colors.danger}>{err}</T> : null}
      {left > 0 ? <T color={colors.onSurfaceVariant}>{t('auth.resendIn', { s: left })}</T> : <Button kind="ghost" title={t('auth.resend')} onPress={resend} />}
      {app === 'user' ? <Input label={t('auth.referralLabel')} hint={t('auth.referralHint')} autoCapitalize="characters" value={referral} onChangeText={setReferral} maxLength={16} /> : null}
    </Screen>
  );
}

/* ---------------- notifications (6.3 + partner) ---------------- */
interface NotificationRow { id: string; kind: string; title: string; body: string; read_at: string | null; created_at: string }
export function NotificationsScreen({ onBack }: { onBack: () => void }) {
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<{ items: NotificationRow[] }>('/me/notifications'), 0);
  return (
    <Screen scroll={false} padded={false}>
      <AppBar title={t('notifications.title')} onBack={onBack} right={<Button small kind="ghost" title={t('notifications.markRead')} onPress={async () => { await api.post('/me/notifications/read'); void q.refresh(); }} />} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView error={q.error} onRetry={q.refresh} /> : (
        <FlatList data={q.data?.items ?? []} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: space.page, gap: space.sm, flexGrow: 1 }}
          ListEmptyComponent={<Empty icon="notifications-none" title={t('notifications.empty')} />}
          renderItem={({ item }) => (
            <Card style={!item.read_at ? { borderColor: colors.primary } : undefined}>
              <T v="titleMd">{item.title}</T>
              <T color={colors.onSurfaceVariant}>{item.body}</T>
              <T v="labelSm" color={colors.onSurfaceVariant}>{formatDate(item.created_at, lang ?? 'en')} · {formatTime(item.created_at, lang ?? 'en')}</T>
            </Card>
          )} />
      )}
    </Screen>
  );
}

/* ---------------- chat (new) ---------------- */
interface ChatMsg { id: string; mine: boolean; body: string; at: string }
export function ChatScreen({ kind, id, title, onBack }: { kind: 'ride' | 'booking'; id: string; title: string; onBack: () => void }) {
  const { t, api, lang } = useApp();
  const [text, setText] = useState('');
  const q = usePoll(() => api.get<{ closed: boolean; items: ChatMsg[] }>(`/safety/chat/${kind}/${id}`), 3000, [id]);
  const listRef = useRef<FlatList<ChatMsg>>(null);
  const send = async (body: string) => {
    if (!body.trim()) return;
    setText('');
    try { await api.post(`/safety/chat/${kind}/${id}`, { body }); void q.refresh(); } catch (e) { Alert.alert(t('chat.title'), errMsg(e)); }
  };
  const quick = [t('chat.quick1'), t('chat.quick2'), t('chat.quick3'), t('chat.quick4')];
  return (
    <Screen scroll={false} padded={false}>
      <AppBar title={title} onBack={onBack} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <FlatList ref={listRef} data={q.data?.items ?? []} keyExtractor={(m) => m.id} onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: true })}
          contentContainerStyle={{ padding: space.page, gap: space.sm, flexGrow: 1 }}
          ListHeaderComponent={<T v="labelMd" color={colors.onSurfaceVariant} center>{t('chat.hidden')}</T>}
          renderItem={({ item }) => (
            <View style={{ alignSelf: item.mine ? 'flex-end' : 'flex-start', maxWidth: '80%', backgroundColor: item.mine ? colors.primary : colors.surfaceContainer, borderRadius: radius.md, padding: space.sm }}>
              <T color={item.mine ? colors.onPrimary : colors.onSurface}>{item.body}</T>
              <T v="labelSm" color={item.mine ? colors.primaryContainer : colors.onSurfaceVariant}>{formatTime(item.at, lang ?? 'en')}</T>
            </View>
          )} />
        {q.data?.closed ? <T center color={colors.onSurfaceVariant} style={{ padding: space.md }}>{t('chat.closed')}</T> : (
          <View style={{ padding: space.sm, gap: space.sm, borderTopWidth: 1, borderTopColor: colors.outlineVariant }}>
            <FlatList horizontal data={quick} keyExtractor={(x) => x} showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}
              renderItem={({ item }) => <Chip label={item} onPress={() => send(item)} />} />
            <View style={{ flexDirection: 'row', gap: space.sm, alignItems: 'center' }}>
              <TextInput value={text} onChangeText={setText} placeholder={t('chat.placeholder')} maxLength={500} placeholderTextColor={colors.onSurfaceVariant}
                style={{ flex: 1, minHeight: 48, borderRadius: radius.md, backgroundColor: colors.surfaceContainer, paddingHorizontal: space.md, fontSize: 16, color: colors.onSurface }} />
              <Pressable onPress={() => send(text)} accessibilityLabel="Send" style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name="send" color={colors.onPrimary} />
              </Pressable>
            </View>
          </View>
        )}
      </KeyboardAvoidingView>
    </Screen>
  );
}

/* ---------------- support (4.5, 6.4 contact, partner support) ---------------- */
const CATS = ['lost_item', 'fare_dispute', 'safety', 'payment', 'feedback', 'account', 'other'] as const;
export function SupportNewScreen({ onBack, onSent, rideId, bookingId, initialCategory }: { onBack: () => void; onSent: () => void; rideId?: string; bookingId?: string; initialCategory?: (typeof CATS)[number] }) {
  const { t, api } = useApp();
  const [cat, setCat] = useState<(typeof CATS)[number]>(initialCategory ?? 'feedback');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [rating, setRating] = useState(0);
  const [busy, setBusy] = useState(false);
  const send = async () => {
    setBusy(true);
    try {
      await api.post('/safety/support/tickets', { category: cat, subject: subject || t(`support.c_${cat}`), body, rideId, bookingId, rating: cat === 'feedback' && rating ? rating : undefined });
      Alert.alert(t('support.title'), t('support.sent'));
      onSent();
    } catch (e) { Alert.alert(t('support.title'), errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button title={t('support.send')} disabled={body.trim().length < 3} loading={busy} onPress={send} />}>
      <AppBar title={t('support.title')} onBack={onBack} />
      <T v="titleMd">{t('support.category')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {CATS.map((c) => <Chip key={c} label={t(`support.c_${c}`)} active={cat === c} onPress={() => setCat(c)} />)}
      </View>
      {cat === 'feedback' ? <><T v="titleMd">{t('support.rateApp')}</T><Stars value={rating} onChange={setRating} /></> : null}
      <Input label={t('support.subject')} value={subject} onChangeText={setSubject} maxLength={120} />
      <Input label={t('support.message')} value={body} onChangeText={setBody} multiline numberOfLines={5} maxLength={2000} style={{ minHeight: 120, textAlignVertical: 'top', paddingTop: 12 }} />
    </Screen>
  );
}

interface TicketRow { id: string; code: string; category: string; status: string; subject: string; created_at: string }
export function SupportListScreen({ onBack, onNew, onOpen }: { onBack: () => void; onNew: () => void; onOpen: (id: string) => void }) {
  const { t, api, lang } = useApp();
  const q = usePoll(() => api.get<{ items: TicketRow[] }>('/safety/support/tickets'), 0);
  return (
    <Screen scroll={false} padded={false} footer={<Button title={t('help.newTicket')} icon="add" onPress={onNew} />}>
      <AppBar title={t('help.myTickets')} onBack={onBack} />
      {q.loading && !q.data ? <Loading /> : q.error ? <ErrorView error={q.error} onRetry={q.refresh} /> : (
        <FlatList data={q.data?.items ?? []} keyExtractor={(i) => i.id} contentContainerStyle={{ padding: space.page, gap: space.sm, flexGrow: 1 }}
          ListEmptyComponent={<Empty icon="support-agent" title={t('states.emptyTitle')} />}
          renderItem={({ item }) => (
            <Card onPress={() => onOpen(item.id)}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <T v="labelMd" color={colors.onSurfaceVariant}>{item.code} · {formatDate(item.created_at, lang ?? 'en')}</T>
                <Badge label={t(`support.status_${item.status}`)} tone={item.status === 'resolved' ? 'success' : 'accent'} />
              </View>
              <T v="titleMd">{item.subject}</T>
            </Card>
          )} />
      )}
    </Screen>
  );
}

export function SupportThreadScreen({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, api, lang } = useApp();
  const [reply, setReply] = useState('');
  const q = usePoll(() => api.get<{ code: string; subject: string; status: string; messages: Array<{ id: string; author_type: string; body: string; created_at: string }> }>(`/safety/support/tickets/${id}`), 10_000, [id]);
  if (!q.data) return <Screen><AppBar title={t('support.title')} onBack={onBack} />{q.error ? <ErrorView error={q.error} onRetry={q.refresh} /> : <Loading />}</Screen>;
  return (
    <Screen footer={<View style={{ flexDirection: 'row', gap: space.sm }}><View style={{ flex: 1 }}><Input value={reply} onChangeText={setReply} placeholder={t('support.reply')} /></View>
      <Button title={t('common.submit')} disabled={!reply.trim()} onPress={async () => { await api.post(`/safety/support/tickets/${id}/messages`, { body: reply }); setReply(''); void q.refresh(); }} /></View>}>
      <AppBar title={q.data.code} onBack={onBack} />
      <T v="titleLg">{q.data.subject}</T>
      {q.data.messages.map((m) => (
        <Card key={m.id} style={m.author_type === 'admin' ? { backgroundColor: colors.primaryContainer } : undefined}>
          <T v="labelSm" color={colors.onSurfaceVariant}>{m.author_type === 'admin' ? 'ChaloRide' : '•'} · {formatDate(m.created_at, lang ?? 'en')} {formatTime(m.created_at, lang ?? 'en')}</T>
          <T>{m.body}</T>
        </Card>
      ))}
    </Screen>
  );
}

/* ---------------- edit profile (new) ---------------- */
export function EditProfileScreen({ onBack, onSaved, title }: { onBack: () => void; onSaved: () => void; title?: string }) {
  const { t, api, me, refreshMe } = useApp();
  const [name, setName] = useState(me?.fullName ?? '');
  const [gender, setGender] = useState<'female' | 'male' | 'other' | null>(me?.gender ?? null);
  const [email, setEmail] = useState(me?.email ?? '');
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await api.patch('/me', { fullName: name.trim(), gender, email: email.trim() || null }); await refreshMe(); onSaved(); }
    catch (e) { Alert.alert(t('profile.edit'), errMsg(e)); } finally { setBusy(false); }
  };
  return (
    <Screen footer={<Button title={t('common.save')} disabled={name.trim().length < 2} loading={busy} onPress={save} />}>
      <AppBar title={title ?? t('profile.edit')} onBack={onBack} />
      <Input label={t('onboarding.fullName')} value={name} onChangeText={setName} placeholder={t('onboarding.fullNamePlaceholder')} maxLength={80} />
      <T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.gender')}</T>
      <View style={{ flexDirection: 'row', gap: space.sm }}>
        {(['female', 'male', 'other'] as const).map((g) => <Chip key={g} label={t(`onboarding.${g}`)} active={gender === g} onPress={() => setGender(g)} />)}
      </View>
      <T v="labelMd" color={colors.onSurfaceVariant}>{t('onboarding.genderHint')}</T>
      <Input label={`${t('profile.email')} (${t('common.optional')})`} value={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" />
      <Row icon="phone" title={t('profile.phone')} subtitle={me?.phone ?? ''} />
    </Screen>
  );
}

/* ---------------- device helpers ---------------- */
export async function currentPosition(): Promise<{ lat: number; lng: number } | null> {
  if (process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY === 'true') return { lat: 17.4375, lng: 78.4482 };
  const perm = await Location.getForegroundPermissionsAsync();
  if (!perm.granted) {
    const req = await Location.requestForegroundPermissionsAsync();
    if (!req.granted) return null;
  }
  const last = await Location.getLastKnownPositionAsync();
  if (last && Date.now() - last.timestamp < 60_000) return { lat: last.coords.latitude, lng: last.coords.longitude };
  const p = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
  return { lat: p.coords.latitude, lng: p.coords.longitude };
}

/** Registers for Expo push. Needs a development/preview build on Android (Expo Go no longer supports remote push on Android). */
export async function registerPush(api: ReturnType<typeof useApp>['api']): Promise<void> {
  if (process.env.EXPO_PUBLIC_SYNTHETIC_DATA_ONLY === 'true') return;
  try {
    if (!Device.isDevice) return;
    if (Platform.OS === 'android') await Notifications.setNotificationChannelAsync('default', { name: 'default', importance: Notifications.AndroidImportance.HIGH });
    const { status } = await Notifications.getPermissionsAsync();
    const final = status === 'granted' ? status : (await Notifications.requestPermissionsAsync()).status;
    if (final !== 'granted') return;
    const projectId = process.env.EXPO_PUBLIC_EAS_PROJECT_ID
      || Constants.expoConfig?.extra?.eas?.projectId
      || Constants.easConfig?.projectId;
    if (!projectId) throw new Error('EAS project ID is missing. Link this app to EAS or set EXPO_PUBLIC_EAS_PROJECT_ID.');
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    await api.post('/me/push-token', { token, platform: Platform.OS });
  } catch (error) {
    console.warn('[push] registration failed', error instanceof Error ? error.message : String(error));
  }
}

export function useOnce(fn: () => void) {
  const done = useRef(false);
  useEffect(() => { if (!done.current) { done.current = true; fn(); } }, [fn]);
}
