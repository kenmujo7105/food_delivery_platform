import React from 'react';
import { View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { NotificationBellButton } from '@/components/NotificationBellButton';
import { COLORS } from '@/constants/foodTheme';

export default function OwnerTabsLayout() {
  return (
    <Tabs
      screenOptions={{
        tabBarActiveTintColor: COLORS.primary,
        tabBarInactiveTintColor: COLORS.textLight,
        tabBarStyle: {
          backgroundColor: COLORS.card,
          borderTopColor: COLORS.border,
          height: 62,
          paddingBottom: 8,
          paddingTop: 6,
        },
        tabBarLabelStyle: { fontSize: 11, fontWeight: '700' },
        headerStyle: { backgroundColor: COLORS.card },
        headerTitleStyle: { fontWeight: '800', color: COLORS.text },
        headerShadowVisible: false,
        headerRight: () => (
          <View style={{ marginRight: 14 }}>
            <NotificationBellButton />
          </View>
        ),
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Đơn quán',
          headerTitle: 'Quản lý đơn hàng',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="receipt" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="restaurants"
        options={{
          title: 'Nhà hàng',
          headerTitle: 'Quán & Thực đơn',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="storefront" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Tài khoản',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person" size={size} color={String(color)} />
          ),
        }}
      />
    </Tabs>
  );
}
