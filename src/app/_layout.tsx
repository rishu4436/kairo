import '../global.css'

import { Stack } from 'expo-router'
import { AppProviders } from '@/features/core/data-access/app-providers'

export default function Layout() {
  return (
    <AppProviders>
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" />
        <Stack.Screen name="tools" />
        <Stack.Screen name="wallet" />
        <Stack.Screen name="settings" />
      </Stack>
    </AppProviders>
  )
}
