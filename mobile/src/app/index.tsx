import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Redirect } from 'expo-router';
import { COLORS } from '@/constants/foodTheme';
import { useAuth } from '@/context/AuthContext';
import { getHomeRouteForRole } from '@/components/SharedProfileScreen';

export default function IndexScreen() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return (
      <View style={styles.center}>
        <Text style={styles.logo}>🍜</Text>
        <Text style={styles.brand}>Food Delivery</Text>
        <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: 16 }} />
      </View>
    );
  }

  if (!user) {
    return <Redirect href="/(auth)/login" />;
  }

  return <Redirect href={getHomeRouteForRole(user.role)} />;
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.bg,
  },
  logo: { fontSize: 52 },
  brand: { fontSize: 22, fontWeight: '900', color: COLORS.text, marginTop: 8 },
});
