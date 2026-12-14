import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import {
  COLORS,
  DELIVERY_STATUS_META,
  formatTime,
  formatVnd,
} from '@/constants/foodTheme';
import { api } from '@/lib/api';
import { computeBearing, formatDistance, formatEta, resampleRoute } from '@/lib/geo';
import { buildGoogleMapsDirectionsUrl, buildGoogleMapsPlaceUrl, openGoogleMapsUrl } from '@/lib/maps';
import { LiveTrackingWebView } from '@/components/LiveTrackingWebView';
import { StatusBadge } from '@/components/StatusBadge';
import type { Delivery, DeliveryStatus, DeliveryTrackingConfig } from '@/types/api';

const ORDER_STAGE_HINT: Record<string, { text: string; ready: boolean }> = {
  confirmed: { text: 'Quán mới xác nhận (chưa xong món)', ready: false },
  preparing: { text: 'Quán đang chế biến món...', ready: false },
  ready_for_pickup: { text: 'Món đã xong — Sẵn sàng lấy hàng!', ready: true },
  cancelled: { text: 'Đơn đã bị huỷ', ready: false },
};

type SimStatus = 'idle' | 'loading' | 'running' | 'paused' | 'arrived';
type SimSpeed = 1 | 2 | 4;

interface SimState {
  deliveryId: number | null;
  status: SimStatus;
  speed: SimSpeed;
  stepIndex: number;
  totalSteps: number;
  progress: number;
  routeCoords: [number, number][] | null;
  currentPos: { lat: number; lng: number; heading: number | null } | null;
  remainingMeters: number | null;
  etaSeconds: number | null;
  distanceToCustomerMeters: number | null;
  withinGeofence: boolean;
}

const INITIAL_SIM: SimState = {
  deliveryId: null,
  status: 'idle',
  speed: 1,
  stepIndex: 0,
  totalSteps: 0,
  progress: 0,
  routeCoords: null,
  currentPos: null,
  remainingMeters: null,
  etaSeconds: null,
  distanceToCustomerMeters: null,
  withinGeofence: false,
};

export default function ShipperDeliveriesScreen() {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [trackingConfig, setTrackingConfig] = useState<DeliveryTrackingConfig | null>(null);

  // Route simulator state (chỉ dùng khi DEMO_MODE=true)
  const [sim, setSim] = useState<SimState>(INITIAL_SIM);
  const simTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const simWaypointsRef = useRef<[number, number][]>([]);
  const simIndexRef = useRef(0);
  const simDeliveryIdRef = useRef<number | null>(null);
  const simSpeedRef = useRef<SimSpeed>(1);
  const simInFlightRef = useRef(false);

  // Real GPS tracker state
  const [gpsDeliveryId, setGpsDeliveryId] = useState<number | null>(null);
  const [gpsPos, setGpsPos] = useState<{
    lat: number;
    lng: number;
    heading: number | null;
    distanceToCustomerMeters: number | null;
    withinGeofence: boolean;
  } | null>(null);
  const gpsSubRef = useRef<Location.LocationSubscription | null>(null);
  const gpsLastSentRef = useRef(0);

  // Cached route preview per deliveryId (để hiển thị polyline ngay khi vừa bắt đầu giao)
  const [routesByDelivery, setRoutesByDelivery] = useState<Record<number, [number, number][]>>({});

  const clearSimTimer = useCallback(() => {
    if (simTimerRef.current) {
      clearInterval(simTimerRef.current);
      simTimerRef.current = null;
    }
  }, []);

  const stopSimulator = useCallback(() => {
    clearSimTimer();
    simDeliveryIdRef.current = null;
    simWaypointsRef.current = [];
    simIndexRef.current = 0;
    setSim((prev) => ({ ...INITIAL_SIM, speed: prev.speed }));
  }, [clearSimTimer]);

  const stopGps = useCallback(() => {
    if (gpsSubRef.current) {
      gpsSubRef.current.remove();
      gpsSubRef.current = null;
    }
    setGpsDeliveryId(null);
    setGpsPos(null);
  }, []);

  useEffect(() => {
    return () => {
      clearSimTimer();
      if (gpsSubRef.current) {
        gpsSubRef.current.remove();
        gpsSubRef.current = null;
      }
    };
  }, [clearSimTimer]);

  const loadDeliveries = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const list = await api.listDeliveries();
      setDeliveries(list);
    } catch (err: any) {
      if (!silent) Alert.alert('Lỗi', err?.message || 'Không thể tải danh sách giao hàng');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    api
      .getDeliveryConfig()
      .then(setTrackingConfig)
      .catch(() => {});
  }, []);

  // Tự tải trước lộ trình cho các đơn đang giao có đủ tọa độ
  useEffect(() => {
    const activeDeliveries = deliveries.filter(
      (d) =>
        d.status === 'delivering' &&
        d.restaurant_lat != null &&
        d.restaurant_lng != null &&
        d.customer_lat != null &&
        d.customer_lng != null &&
        !routesByDelivery[d.id],
    );
    for (const d of activeDeliveries) {
      api
        .getDeliveryRoute(d.id)
        .then((res) => {
          setRoutesByDelivery((prev) => ({ ...prev, [d.id]: res.coordinates }));
        })
        .catch(() => {});
    }
  }, [deliveries, routesByDelivery]);

  // Tự dừng giả lập / GPS nếu đơn không còn ở trạng thái delivering
  useEffect(() => {
    if (simDeliveryIdRef.current) {
      const d = deliveries.find((item) => item.id === simDeliveryIdRef.current);
      if (d && d.status !== 'delivering') stopSimulator();
    }
    if (gpsDeliveryId) {
      const d = deliveries.find((item) => item.id === gpsDeliveryId);
      if (d && d.status !== 'delivering') stopGps();
    }
  }, [deliveries, gpsDeliveryId, stopSimulator, stopGps]);

  useFocusEffect(
    useCallback(() => {
      void loadDeliveries(deliveries.length > 0);
      const timer = setInterval(() => void loadDeliveries(true), 4000);
      return () => clearInterval(timer);
    }, [loadDeliveries, deliveries.length]),
  );

  const sendSimPoint = useCallback(
    async (idx: number) => {
      const deliveryId = simDeliveryIdRef.current;
      const waypoints = simWaypointsRef.current;
      if (!deliveryId || idx < 0 || idx >= waypoints.length) return;
      if (simInFlightRef.current && idx < waypoints.length - 1) return;

      const [lat, lng] = waypoints[idx];
      const nextIdx = Math.min(idx + 1, waypoints.length - 1);
      const prevIdx = Math.max(0, idx - 1);
      const heading =
        nextIdx !== idx
          ? computeBearing(lat, lng, waypoints[nextIdx][0], waypoints[nextIdx][1])
          : idx !== prevIdx
            ? computeBearing(waypoints[prevIdx][0], waypoints[prevIdx][1], lat, lng)
            : 0;

      simInFlightRef.current = true;
      try {
        const res = await api.postShipperLocation(deliveryId, {
          lat,
          lng,
          heading,
          source: 'simulated',
        });
        const totalSteps = Math.max(1, waypoints.length - 1);
        const isLast = idx >= waypoints.length - 1;
        setSim((prev) => ({
          ...prev,
          stepIndex: idx,
          totalSteps,
          progress: isLast ? 1 : res.progress ?? idx / totalSteps,
          currentPos: { lat, lng, heading },
          remainingMeters: res.remainingMeters,
          etaSeconds: res.etaSeconds,
          distanceToCustomerMeters: res.distanceToCustomerMeters,
          withinGeofence: res.withinGeofence || isLast,
          status: isLast ? 'arrived' : prev.status === 'loading' ? 'running' : prev.status,
        }));

        if (isLast) {
          clearSimTimer();
          Alert.alert('Đã tới nơi!', 'Shipper đã đứng tại vị trí khách hàng. Bạn có thể bấm "Giao thành công".');
          void loadDeliveries(true);
        }
      } catch (err: any) {
        clearSimTimer();
        setSim((prev) => ({ ...prev, status: 'paused' }));
        Alert.alert('Lỗi giả lập', err?.message || 'Không thể gửi tọa độ lên server');
      } finally {
        simInFlightRef.current = false;
      }
    },
    [clearSimTimer, loadDeliveries],
  );

  const startSimInterval = useCallback(
    (spd: SimSpeed) => {
      clearSimTimer();
      const baseTick = trackingConfig?.simulateTickMs || 1000;
      const interval = Math.max(250, Math.round(baseTick / spd));
      simTimerRef.current = setInterval(() => {
        const next = simIndexRef.current + 1;
        if (next >= simWaypointsRef.current.length) {
          clearSimTimer();
          return;
        }
        simIndexRef.current = next;
        void sendSimPoint(next);
      }, interval);
    },
    [clearSimTimer, sendSimPoint, trackingConfig?.simulateTickMs],
  );

  const startSimulator = async (deliveryId: number) => {
    stopGps();
    clearSimTimer();
    simDeliveryIdRef.current = deliveryId;
    simIndexRef.current = 0;

    setSim((prev) => ({
      ...INITIAL_SIM,
      deliveryId,
      speed: prev.speed,
      status: 'loading',
    }));

    try {
      const routeRes = await api.getDeliveryRoute(deliveryId);
      setRoutesByDelivery((prev) => ({ ...prev, [deliveryId]: routeRes.coordinates }));
      const steps = trackingConfig?.simulateSteps || 20;
      const sampled = resampleRoute(routeRes.coordinates, steps);
      if (sampled.length < 2) {
        throw new Error('Không đủ tọa độ để chạy giả lập');
      }
      simWaypointsRef.current = sampled;
      simIndexRef.current = 0;

      setSim((prev) => ({
        ...prev,
        deliveryId,
        status: 'running',
        stepIndex: 0,
        totalSteps: sampled.length - 1,
        routeCoords: routeRes.coordinates,
        remainingMeters: routeRes.distanceMeters,
        etaSeconds: routeRes.durationSeconds,
      }));

      await sendSimPoint(0);
      startSimInterval(simSpeedRef.current);
    } catch (err: any) {
      setSim((prev) => ({ ...INITIAL_SIM, speed: prev.speed }));
      Alert.alert('Không thể chạy giả lập', err?.message || 'Vui lòng thử lại');
    }
  };

  const pauseSimulator = () => {
    clearSimTimer();
    setSim((prev) => (prev.status === 'running' ? { ...prev, status: 'paused' } : prev));
  };

  const resumeSimulator = () => {
    if (!simDeliveryIdRef.current || simIndexRef.current >= simWaypointsRef.current.length - 1) return;
    setSim((prev) => ({ ...prev, status: 'running' }));
    startSimInterval(simSpeedRef.current);
  };

  const changeSimSpeed = (spd: SimSpeed) => {
    simSpeedRef.current = spd;
    setSim((prev) => {
      if (prev.status === 'running') {
        startSimInterval(spd);
      }
      return { ...prev, speed: spd };
    });
  };

  const toggleRealGps = async (deliveryId: number) => {
    if (gpsDeliveryId === deliveryId) {
      stopGps();
      return;
    }

    stopSimulator();
    stopGps();

    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Thiếu quyền GPS', 'Vui lòng cấp quyền truy cập vị trí cho ứng dụng.');
        return;
      }

      setGpsDeliveryId(deliveryId);
      gpsLastSentRef.current = 0;

      gpsSubRef.current = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.High,
          timeInterval: 3000,
          distanceInterval: 5,
        },
        async (loc) => {
          const now = Date.now();
          if (now - gpsLastSentRef.current < 2500) return;
          gpsLastSentRef.current = now;

          const lat = loc.coords.latitude;
          const lng = loc.coords.longitude;
          const heading =
            typeof loc.coords.heading === 'number' && loc.coords.heading >= 0
              ? loc.coords.heading
              : null;
          try {
            const res = await api.postShipperLocation(deliveryId, {
              lat,
              lng,
              heading,
              source: 'gps',
            });
            setGpsPos({
              lat: res.lat,
              lng: res.lng,
              heading: res.heading,
              distanceToCustomerMeters: res.distanceToCustomerMeters,
              withinGeofence: res.withinGeofence,
            });
          } catch {
            // ignore transient network glitches
          }
        },
      );
    } catch (err: any) {
      stopGps();
      Alert.alert('Lỗi GPS', err?.message || 'Không thể bật định vị trên thiết bị');
    }
  };

  const updateStatus = async (id: number, status: DeliveryStatus) => {
    setBusyId(id);
    try {
      await api.updateDeliveryStatus(id, status);
      if (status === 'delivered' || status === 'failed') {
        if (simDeliveryIdRef.current === id) stopSimulator();
        if (gpsDeliveryId === id) stopGps();
      }
      await loadDeliveries(true);
    } catch (err: any) {
      Alert.alert('Không thể cập nhật', err?.message || 'Vui lòng thử lại');
    } finally {
      setBusyId(null);
    }
  };

  if (loading && deliveries.length === 0) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={COLORS.primary} />
      </View>
    );
  }

  return (
    <FlatList
      style={styles.container}
      contentContainerStyle={styles.content}
      data={deliveries}
      keyExtractor={(d) => String(d.id)}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => {
            setRefreshing(true);
            void loadDeliveries(true);
          }}
          tintColor={COLORS.primary}
        />
      }
      renderItem={({ item }) => {
        const meta = DELIVERY_STATUS_META[item.status] || DELIVERY_STATUS_META.pending;
        const stage = item.order_status ? ORDER_STAGE_HINT[item.order_status] : null;
        const busy = busyId === item.id;

        const isSimForThis = sim.deliveryId === item.id;
        const isGpsForThis = gpsDeliveryId === item.id;
        const hasCoords =
          item.restaurant_lat != null &&
          item.restaurant_lng != null &&
          item.customer_lat != null &&
          item.customer_lng != null;

        const liveShipper =
          isSimForThis && sim.currentPos
            ? sim.currentPos
            : isGpsForThis && gpsPos
              ? { lat: gpsPos.lat, lng: gpsPos.lng, heading: gpsPos.heading }
              : item.shipper_lat != null && item.shipper_lng != null
                ? { lat: item.shipper_lat, lng: item.shipper_lng, heading: item.shipper_heading }
                : null;

        const activeRoute = (isSimForThis && sim.routeCoords) || routesByDelivery[item.id] || null;
        const arrivedNow =
          (isSimForThis && sim.withinGeofence) || (isGpsForThis && Boolean(gpsPos?.withinGeofence));
        const progressPct = isSimForThis ? Math.round(Math.max(0, Math.min(1, sim.progress)) * 100) : 0;

        return (
          <View style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.title} numberOfLines={1}>
                {item.restaurant_name || `Đơn #${item.order_id.slice(0, 8).toUpperCase()}`}
              </Text>
              <StatusBadge label={meta.label} color={meta.color} bg={meta.bg} />
            </View>

            <Text style={styles.metaText}>
              Mã giao #{item.id} · Đơn #{item.order_id.slice(0, 8).toUpperCase()} ·{' '}
              {formatTime(item.created_at)}
            </Text>

            {!!item.restaurant_address && (
              <Text style={styles.infoLine}>🏪 Lấy món: {item.restaurant_address}</Text>
            )}
            {!!item.customer_address && (
              <Text style={styles.infoLine}>📍 Giao tới: {item.customer_address}</Text>
            )}
            {!!item.customer_phone && (
              <Text style={styles.infoLine}>📞 Khách hàng: {item.customer_phone}</Text>
            )}
            {item.total != null && (
              <Text style={styles.priceLine}>
                💰 Tổng đơn: {formatVnd(item.total)} (
                {item.payment_method === 'cod' ? 'Thu tiền mặt COD' : 'Đã thanh toán ví'})
              </Text>
            )}

            <View style={styles.mapActionsRow}>
              {(item.restaurant_address || (item.restaurant_lat != null && item.restaurant_lng != null)) && (
                <Pressable
                  style={styles.mapOutlineBtn}
                  onPress={() =>
                    void openGoogleMapsUrl(
                      buildGoogleMapsPlaceUrl({
                        lat: item.restaurant_lat,
                        lng: item.restaurant_lng,
                        address: item.restaurant_address || item.restaurant_name,
                      }),
                    )
                  }
                >
                  <Ionicons name="storefront-outline" size={14} color={COLORS.primary} />
                  <Text style={styles.mapOutlineText}>Vị trí quán</Text>
                </Pressable>
              )}
              {(item.customer_address || (item.customer_lat != null && item.customer_lng != null)) && (
                <Pressable
                  style={styles.mapDirBtn}
                  onPress={() =>
                    void openGoogleMapsUrl(
                      buildGoogleMapsDirectionsUrl({
                        originLat: item.status === 'delivering' ? item.restaurant_lat : undefined,
                        originLng: item.status === 'delivering' ? item.restaurant_lng : undefined,
                        originAddress: item.status === 'delivering' ? item.restaurant_address : undefined,
                        destLat: item.status === 'picking_up' ? item.restaurant_lat : item.customer_lat,
                        destLng: item.status === 'picking_up' ? item.restaurant_lng : item.customer_lng,
                        destAddress:
                          item.status === 'picking_up'
                            ? item.restaurant_address || item.restaurant_name
                            : item.customer_address,
                      }),
                    )
                  }
                >
                  <Ionicons name="navigate" size={14} color="#fff" />
                  <Text style={styles.mapDirText}>
                    {item.status === 'picking_up' ? 'Chỉ đường tới quán' : 'Chỉ đường Google Maps'}
                  </Text>
                </Pressable>
              )}
            </View>

            {/* Bảng theo dõi & Phát vị trí trực tiếp khi đang giao */}
            {item.status === 'delivering' && (
              <View style={styles.trackingPanel}>
                <View style={styles.rowBetween}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Ionicons name="locate" size={15} color={COLORS.primary} />
                    <Text style={styles.trackingTitle}>Phát vị trí trực tiếp</Text>
                  </View>
                  {trackingConfig?.demoMode && (
                    <View style={styles.demoPill}>
                      <Text style={styles.demoPillText}>DEMO_MODE</Text>
                    </View>
                  )}
                </View>

                {hasCoords && (
                  <LiveTrackingWebView
                    restaurant={{
                      name: item.restaurant_name,
                      address: item.restaurant_address,
                      lat: item.restaurant_lat,
                      lng: item.restaurant_lng,
                    }}
                    customer={{
                      address: item.customer_address,
                      lat: item.customer_lat,
                      lng: item.customer_lng,
                    }}
                    shipper={liveShipper}
                    route={activeRoute}
                    geofenceMeters={trackingConfig?.geofenceMeters ?? 150}
                    showGeofenceCircle={Boolean(trackingConfig?.enforceGeofence || trackingConfig?.demoMode)}
                    height={190}
                    animationDurationMs={
                      isSimForThis && sim.status === 'running'
                        ? Math.max(220, Math.round((trackingConfig?.simulateTickMs || 1000) / sim.speed) - 60)
                        : 1000
                    }
                  />
                )}

                {isSimForThis && sim.status !== 'idle' && (
                  <View style={{ gap: 4 }}>
                    <View style={styles.rowBetween}>
                      <Text style={styles.simMetaText}>
                        {sim.status === 'arrived'
                          ? '✅ Đã tới vị trí khách hàng!'
                          : `Đang giả lập (${sim.stepIndex}/${sim.totalSteps}) · ${formatDistance(sim.remainingMeters)} · ${formatEta(sim.etaSeconds)}`}
                      </Text>
                      <Text style={styles.simPctText}>{progressPct}%</Text>
                    </View>
                    <View style={styles.progressTrack}>
                      <View
                        style={[
                          styles.progressFill,
                          {
                            width: `${progressPct}%`,
                            backgroundColor: arrivedNow ? COLORS.success : COLORS.primary,
                          },
                        ]}
                      />
                    </View>
                  </View>
                )}

                {isGpsForThis && (
                  <Text style={styles.gpsActiveText}>
                    📡 Đang phát GPS thực
                    {gpsPos?.distanceToCustomerMeters != null
                      ? ` · Cách khách ${formatDistance(gpsPos.distanceToCustomerMeters)}`
                      : '...'}
                  </Text>
                )}

                <View style={styles.trackingControlsRow}>
                  {trackingConfig?.demoMode && hasCoords && (
                    <>
                      {(!isSimForThis || sim.status === 'idle' || sim.status === 'arrived') && (
                        <Pressable
                          style={styles.simBtn}
                          onPress={() => void startSimulator(item.id)}
                        >
                          <Ionicons
                            name={isSimForThis && sim.status === 'arrived' ? 'refresh' : 'play'}
                            size={14}
                            color="#fff"
                          />
                          <Text style={styles.simBtnText}>
                            {isSimForThis && sim.status === 'arrived'
                              ? 'Giả lập lại'
                              : 'Giả lập di chuyển'}
                          </Text>
                        </Pressable>
                      )}
                      {isSimForThis && sim.status === 'loading' && (
                        <View style={styles.simBtn}>
                          <ActivityIndicator size="small" color="#fff" />
                          <Text style={styles.simBtnText}>Đang tải...</Text>
                        </View>
                      )}
                      {isSimForThis && sim.status === 'running' && (
                        <Pressable style={styles.simPauseBtn} onPress={pauseSimulator}>
                          <Ionicons name="pause" size={14} color="#fff" />
                          <Text style={styles.simBtnText}>Tạm dừng</Text>
                        </Pressable>
                      )}
                      {isSimForThis && sim.status === 'paused' && (
                        <Pressable style={styles.simBtn} onPress={resumeSimulator}>
                          <Ionicons name="play" size={14} color="#fff" />
                          <Text style={styles.simBtnText}>Tiếp tục</Text>
                        </Pressable>
                      )}
                    </>
                  )}

                  <Pressable
                    style={[styles.gpsBtn, isGpsForThis && styles.gpsBtnActive]}
                    onPress={() => void toggleRealGps(item.id)}
                  >
                    <Ionicons
                      name="locate"
                      size={14}
                      color={isGpsForThis ? '#fff' : COLORS.text}
                    />
                    <Text style={[styles.gpsBtnText, isGpsForThis && { color: '#fff' }]}>
                      {isGpsForThis ? 'Dừng GPS' : 'GPS thật'}
                    </Text>
                  </Pressable>
                </View>

                {trackingConfig?.demoMode && hasCoords && (
                  <View style={styles.speedRow}>
                    <Text style={styles.speedLabel}>Tốc độ giả lập:</Text>
                    {([1, 2, 4] as SimSpeed[]).map((spd) => (
                      <Pressable
                        key={spd}
                        style={[styles.speedChip, sim.speed === spd && styles.speedChipActive]}
                        onPress={() => changeSimSpeed(spd)}
                      >
                        <Text
                          style={[
                            styles.speedChipText,
                            sim.speed === spd && styles.speedChipTextActive,
                          ]}
                        >
                          {spd}×
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            )}

            {stage && item.status !== 'delivered' && item.status !== 'failed' && (
              <View
                style={[
                  styles.stageBox,
                  { backgroundColor: stage.ready ? COLORS.successSoft : COLORS.warningSoft },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12,
                    fontWeight: '700',
                    color: stage.ready ? COLORS.success : '#B45309',
                  }}
                >
                  {stage.text}
                </Text>
              </View>
            )}

            {item.status === 'pending' && (
              <Pressable
                style={[styles.btn, styles.btnPrimary]}
                disabled={busy}
                onPress={() => updateStatus(item.id, 'picking_up')}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.btnText}>Nhận đơn & Tới quán</Text>
                )}
              </Pressable>
            )}

            {item.status === 'picking_up' && (
              <Pressable
                style={[
                  styles.btn,
                  styles.btnInfo,
                  stage && !stage.ready && { opacity: 0.5 },
                ]}
                disabled={busy || Boolean(stage && !stage.ready)}
                onPress={() => updateStatus(item.id, 'delivering')}
              >
                {busy ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.btnText}>
                    {stage && !stage.ready ? 'Chờ quán xong món...' : 'Đã lấy món · Bắt đầu giao'}
                  </Text>
                )}
              </Pressable>
            )}

            {item.status === 'delivering' && (
              <View style={styles.actionsRow}>
                <Pressable
                  style={[styles.btn, styles.btnDanger]}
                  disabled={busy}
                  onPress={() => updateStatus(item.id, 'failed')}
                >
                  <Text style={styles.btnDangerText}>Thất bại</Text>
                </Pressable>
                <Pressable
                  style={[
                    styles.btn,
                    styles.btnSuccess,
                    arrivedNow && styles.btnArrivedHighlight,
                  ]}
                  disabled={busy}
                  onPress={() => updateStatus(item.id, 'delivered')}
                >
                  {busy ? (
                    <ActivityIndicator color="#fff" size="small" />
                  ) : (
                    <Text style={styles.btnText}>
                      {arrivedNow ? 'Giao thành công ✓' : 'Giao thành công'}
                    </Text>
                  )}
                </Pressable>
              </View>
            )}
          </View>
        );
      }}
      ListEmptyComponent={
        <View style={styles.center}>
          <Text style={{ fontSize: 40 }}>🛵</Text>
          <Text style={styles.emptyTitle}>Chưa có chuyến giao hàng nào</Text>
          <Text style={styles.emptySub}>
            Khi Chủ quán xác nhận đơn hàng, chuyến giao sẽ tự động xuất hiện ở đây qua RabbitMQ Saga.
          </Text>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  content: { padding: 16, gap: 12, flexGrow: 1 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8 },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  emptySub: { fontSize: 13, color: COLORS.textMuted, textAlign: 'center', lineHeight: 19 },
  card: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 14,
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  title: { fontSize: 16, fontWeight: '800', color: COLORS.text, flex: 1 },
  metaText: { fontSize: 11, color: COLORS.textLight },
  infoLine: { fontSize: 13, color: COLORS.text, fontWeight: '600' },
  priceLine: { fontSize: 13, color: COLORS.primary, fontWeight: '800' },
  stageBox: { padding: 9, borderRadius: 10 },
  actionsRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  btn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  btnPrimary: { backgroundColor: COLORS.primary },
  btnInfo: { backgroundColor: COLORS.info },
  btnSuccess: { backgroundColor: COLORS.success },
  btnArrivedHighlight: { borderWidth: 2, borderColor: '#A7F3D0' },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  btnDanger: { backgroundColor: COLORS.dangerSoft },
  btnDangerText: { color: COLORS.danger, fontWeight: '800', fontSize: 14 },
  mapActionsRow: { flexDirection: 'row', gap: 8, marginTop: 2 },
  mapOutlineBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
  },
  mapOutlineText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  mapDirBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: COLORS.success,
  },
  mapDirText: { fontSize: 12, fontWeight: '800', color: '#fff' },
  trackingPanel: {
    backgroundColor: '#FFF7ED',
    borderRadius: 14,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: '#FED7AA',
    marginTop: 4,
  },
  trackingTitle: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  demoPill: {
    backgroundColor: '#FEF3C7',
    borderColor: '#FDE68A',
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 999,
  },
  demoPillText: { fontSize: 10, fontWeight: '800', color: '#92400E' },
  simMetaText: { fontSize: 11, fontWeight: '700', color: COLORS.text, flex: 1 },
  simPctText: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
  progressTrack: {
    height: 6,
    borderRadius: 999,
    backgroundColor: '#E5E7EB',
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: 999 },
  gpsActiveText: { fontSize: 11, fontWeight: '700', color: COLORS.success },
  trackingControlsRow: { flexDirection: 'row', gap: 8 },
  simBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: COLORS.primary,
  },
  simPauseBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 9,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: '#111827',
  },
  simBtnText: { fontSize: 12, fontWeight: '800', color: '#fff' },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 9,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  gpsBtnActive: {
    backgroundColor: COLORS.success,
    borderColor: COLORS.success,
  },
  gpsBtnText: { fontSize: 12, fontWeight: '800', color: COLORS.text },
  speedRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  speedLabel: { fontSize: 11, color: COLORS.textMuted, fontWeight: '600' },
  speedChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  speedChipActive: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  speedChipText: { fontSize: 11, fontWeight: '800', color: COLORS.textMuted },
  speedChipTextActive: { color: '#fff' },
});
