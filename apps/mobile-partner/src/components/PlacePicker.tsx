import React, { useEffect, useState } from 'react';
import { FlatList, Modal, View } from 'react-native';
import { AppBar, Input, Row, T, useApp } from '@chaloride/app-kit';
import { colors, space, type PlaceAddr, type PlaceResult } from '@chaloride/shared';

/** Full-screen place search used by outstation search and publish forms. */
export function PlacePicker({ visible, title, onClose, onPick }: { visible: boolean; title: string; onClose: () => void; onPick: (p: PlaceAddr & { name: string }) => void }) {
  const { t, api } = useApp();
  const [q, setQ] = useState('');
  const [items, setItems] = useState<PlaceResult[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setItems([]); return; }
    const id = setTimeout(() => { api.get<{ items: PlaceResult[] }>(`/me/places/search?q=${encodeURIComponent(q)}`).then((r) => setItems(r.items)).catch(() => setItems([])); }, 350);
    return () => clearTimeout(id);
  }, [q, api]);
  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: 32 }}>
        <AppBar title={title} onBack={onClose} />
        <View style={{ padding: space.page }}><Input value={q} onChangeText={setQ} placeholder={t('common.search')} autoFocus /></View>
        <FlatList data={items} keyExtractor={(p, i) => `${p.lat}${p.lng}${i}`} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingHorizontal: space.page }}
          ListEmptyComponent={<T color={colors.onSurfaceVariant}>{q.length < 2 ? t('search.typeMore') : t('search.noResults')}</T>}
          renderItem={({ item }) => <Row icon="place" title={item.name} subtitle={item.address} onPress={() => { onPick({ name: item.name, address: `${item.name}, ${item.address}`, lat: item.lat, lng: item.lng }); setQ(''); }} />} />
      </View>
    </Modal>
  );
}
