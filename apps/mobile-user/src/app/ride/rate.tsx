import { useLocalSearchParams, useRouter } from 'expo-router';
import React, { useState } from 'react';
import { Alert, View } from 'react-native';
import { AppBar, Button, Card, Chip, errMsg, Input, Loading, Screen, Stars, T, usePoll, useApp } from '@chaloride/app-kit';
import { colors, RIDE_RATING_TAGS, space, type RideView } from '@chaloride/shared';
import { inr } from '@/lib/format';

/* 4.2 rate driver (tips come with online payments after the beta) */
export default function Rate() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { t, api } = useApp();
  const q = usePoll(() => api.get<RideView>(`/rides/${id}`), 0, [id]);
  const [stars, setStars] = useState(5);
  const [tags, setTags] = useState<string[]>([]);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const done = () => router.replace({ pathname: '/ride/receipt', params: { id } });
  const submit = async () => {
    setBusy(true);
    try { await api.post(`/rides/${id}/rate`, { stars, tags, comment: comment || undefined }); done(); }
    catch (e) { Alert.alert(t('rate.title'), errMsg(e)); done(); } finally { setBusy(false); }
  };
  if (!q.data) return <Screen><Loading /></Screen>;
  return (
    <Screen footer={<Button title={t('rate.submit')} loading={busy} onPress={submit} />}>
      <AppBar title={t('rate.title')} right={<Button small kind="ghost" title={t('rate.skip')} onPress={done} />} />
      <Card style={{ alignItems: 'center', backgroundColor: colors.successContainer }}>
        <T v="titleMd" color={colors.onSuccessContainer}>{t('ride.payDirect', { amount: inr(q.data.totalPaise) })}</T>
      </Card>
      <T v="headlineMd" center>{t('rate.how', { name: q.data.driver?.name ?? '' })}</T>
      <Stars value={stars} onChange={setStars} />
      <T v="titleMd">{t('rate.wentWell')}</T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm }}>
        {RIDE_RATING_TAGS.map((tg) => <Chip key={tg} label={t(`rate.t_${tg}`)} active={tags.includes(tg)} onPress={() => setTags((x) => (x.includes(tg) ? x.filter((y) => y !== tg) : [...x, tg]))} />)}
      </View>
      <Input label={t('rate.comment')} value={comment} onChangeText={setComment} maxLength={500} multiline />
    </Screen>
  );
}
