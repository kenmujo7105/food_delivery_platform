import React from 'react';
import { Stack } from 'expo-router';
import { COLORS } from '@/constants/foodTheme';

export default function AuthLayout() {
  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: COLORS.bg },
      }}
    />
  );
}
