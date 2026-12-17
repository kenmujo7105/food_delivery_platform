import React from 'react';
import { View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { NotificationBellButton } from '@/components/NotificationBellButton';
import { COLORS } from '@/constants/foodTheme';

export default function AdminTabsLayout() {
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
        tabBarLabelStyle: { fontSize: 10, fontWeight: '700' },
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
          title: 'Tổng quan',
          headerTitle: 'Trung tâm SOA & Health',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="speedometer" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="restaurants"
        options={{
          title: 'Duyệt quán',
          headerTitle: 'Quản lý & Duyệt nhà hàng',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="storefront" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="users"
        options={{
          title: 'Người dùng',
          headerTitle: 'Quản lý tài khoản',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="people" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="operations"
        options={{
          title: 'Giám sát',
          headerTitle: 'Đơn · Thanh toán · Giao',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="clipboard" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="events"
        options={{
          title: 'Saga',
          headerTitle: 'Luồng sự kiện RabbitMQ',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="radio" size={size} color={String(color)} />
          ),
        }}
      />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Tài khoản',
          headerTitle: 'Tài khoản Admin',
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="person" size={size} color={String(color)} />
          ),
        }}
      />
    </Tabs>
  );
}
