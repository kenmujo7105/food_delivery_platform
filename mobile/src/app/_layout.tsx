import React, { useEffect } from 'react';
import { Stack, useRouter, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { CartProvider } from '@/context/CartContext';
import { getHomeRouteForRole } from '@/components/SharedProfileScreen';
import { COLORS } from '@/constants/foodTheme';

const ROLE_SEGMENT_MAP: Record<string, string> = {
  '(customer)': 'customer',
  '(owner)': 'restaurant_owner',
  '(shipper)': 'shipper',
  '(admin)': 'admin',
};

function AuthNavigationGuard() {
  const { user, isLoading } = useAuth();
  const segments = useSegments();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    const rootSegment = segments[0] as string | undefined;
    if (!rootSegment) return;

    const isAuthGroup = rootSegment === '(auth)';
    if (!user) {
      if (!isAuthGroup) {
        router.replace('/(auth)/login');
      }
      return;
    }

    const expectedRole = ROLE_SEGMENT_MAP[rootSegment];
    if (expectedRole && user.role !== expectedRole) {
      router.replace(getHomeRouteForRole(user.role));
    }
  }, [user, isLoading, segments, router]);

  return null;
}

export default function RootLayout() {
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <CartProvider>
          <AuthNavigationGuard />
          <StatusBar style="dark" />
          <Stack
            screenOptions={{
              headerStyle: { backgroundColor: COLORS.card },
              headerTintColor: COLORS.text,
              headerTitleStyle: { fontWeight: '800' },
              headerShadowVisible: false,
              contentStyle: { backgroundColor: COLORS.bg },
            }}
          >
            <Stack.Screen name="index" options={{ headerShown: false }} />
            <Stack.Screen name="(auth)" options={{ headerShown: false }} />
            <Stack.Screen name="(customer)" options={{ headerShown: false }} />
            <Stack.Screen name="(owner)" options={{ headerShown: false }} />
            <Stack.Screen name="(shipper)" options={{ headerShown: false }} />
            <Stack.Screen name="(admin)" options={{ headerShown: false }} />
            <Stack.Screen name="restaurant/[id]" options={{ title: 'Thực đơn nhà hàng' }} />
            <Stack.Screen name="checkout" options={{ title: 'Xác nhận đặt hàng' }} />
            <Stack.Screen name="order/[id]" options={{ title: 'Theo dõi đơn hàng' }} />
          </Stack>
        </CartProvider>
      </AuthProvider>
    </SafeAreaProvider>
  );
}
