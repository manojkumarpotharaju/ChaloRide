import { useLocalSearchParams, useRouter } from 'expo-router';
import React from 'react';
import { ChatScreen } from '@chaloride/app-kit';

export default function Chat() {
  const { kind, id, title } = useLocalSearchParams<{ kind: 'ride' | 'booking'; id: string; title?: string }>();
  const router = useRouter();
  return <ChatScreen kind={kind} id={id} title={title || 'Chat'} onBack={() => router.back()} />;
}
