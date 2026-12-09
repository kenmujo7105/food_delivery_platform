import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { COLORS } from '@/constants/foodTheme';
import { api } from '@/lib/api';
import type { MapAddressInput } from '@/types/api';

const NativeWebView = WebView as unknown as React.ComponentType<any>;

const PRESET_LABELS = ['Nhà riêng', 'Công ty', 'Cửa hàng', 'Khác'];
const DEFAULT_LAT = 10.7769;
const DEFAULT_LNG = 106.7009;

interface GoogleMapAddressPickerModalProps {
  visible: boolean;
  initialValue?: MapAddressInput | null;
  title?: string;
  showLabel?: boolean;
  showDetail?: boolean;
  defaultLabel?: string;
  onClose: () => void;
  onConfirm: (value: MapAddressInput) => void;
}

function buildMapHtml(apiKey: string, initialLat: number, initialLng: number, hasInitialPin: boolean) {
  const safeKey = encodeURIComponent(apiKey);
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    html, body { width: 100%; height: 100%; overflow: hidden; background: #F3F4F6; }
    #search-wrap {
      position: absolute; top: 10px; left: 10px; right: 10px; z-index: 10;
      display: flex; gap: 6px;
    }
    #search-input {
      flex: 1; height: 42px; border-radius: 12px; border: 1px solid #E5E7EB;
      padding: 0 14px; font-size: 14px; background: #fff; color: #111827;
      box-shadow: 0 2px 10px rgba(0,0,0,0.12); outline: none;
    }
    #search-input:focus { border-color: #EE4D2D; }
    #map { width: 100%; height: 100%; }
    #hint {
      position: absolute; bottom: 10px; left: 10px; right: 10px; z-index: 10;
      background: rgba(255,255,255,0.95); border-radius: 10px; padding: 8px 12px;
      font-size: 12px; color: #4B5563; text-align: center;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
    }
    .pac-container { z-index: 9999 !important; border-radius: 12px; margin-top: 4px; }
  </style>
</head>
<body>
  <div id="search-wrap">
    <input id="search-input" type="text" placeholder="Tìm địa chỉ trên Google Maps..." autocomplete="off" />
  </div>
  <div id="map"></div>
  <div id="hint">Tìm địa chỉ ở trên, hoặc chạm / kéo ghim trên bản đồ</div>

  <script>
    var map, marker, geocoder;

    function postMsg(payload) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    }

    function reverseGeocode(lat, lng) {
      if (!geocoder) {
        postMsg({ type: 'location', formattedAddress: lat.toFixed(5) + ', ' + lng.toFixed(5), latitude: lat, longitude: lng, placeId: null });
        return;
      }
      geocoder.geocode({ location: { lat: lat, lng: lng } }, function(results, status) {
        if (status === 'OK' && results && results.length > 0) {
          var best = results[0];
          document.getElementById('search-input').value = best.formatted_address;
          postMsg({
            type: 'location',
            formattedAddress: best.formatted_address,
            latitude: lat,
            longitude: lng,
            placeId: best.place_id || null
          });
        } else {
          postMsg({
            type: 'location',
            formattedAddress: 'Vị trí Google Maps (' + lat.toFixed(5) + ', ' + lng.toFixed(5) + ')',
            latitude: lat,
            longitude: lng,
            placeId: null
          });
        }
      });
    }

    window.setFoodFastPin = function(lat, lng) {
      if (!map || !marker) return;
      var pos = { lat: Number(lat), lng: Number(lng) };
      map.setCenter(pos);
      map.setZoom(16);
      marker.setPosition(pos);
      marker.setVisible(true);
      reverseGeocode(pos.lat, pos.lng);
    };

    window.gm_authFailure = function() {
      postMsg({ type: 'error', message: 'Google Maps API Key không hợp lệ hoặc chưa bật Maps JavaScript API / Billing.' });
    };

    function initMap() {
      var center = { lat: ${initialLat}, lng: ${initialLng} };
      map = new google.maps.Map(document.getElementById('map'), {
        center: center,
        zoom: ${hasInitialPin ? 16 : 13},
        disableDefaultUI: true,
        zoomControl: true
      });
      marker = new google.maps.Marker({
        map: map,
        position: center,
        draggable: true,
        visible: ${hasInitialPin ? 'true' : 'false'}
      });
      geocoder = new google.maps.Geocoder();

      map.addListener('click', function(e) {
        var lat = e.latLng.lat();
        var lng = e.latLng.lng();
        marker.setPosition({ lat: lat, lng: lng });
        marker.setVisible(true);
        map.panTo({ lat: lat, lng: lng });
        reverseGeocode(lat, lng);
      });

      marker.addListener('dragend', function() {
        var pos = marker.getPosition();
        if (pos) reverseGeocode(pos.lat(), pos.lng());
      });

      var input = document.getElementById('search-input');
      if (google.maps.places && google.maps.places.Autocomplete) {
        var ac = new google.maps.places.Autocomplete(input, {
          componentRestrictions: { country: 'vn' },
          fields: ['formatted_address', 'geometry', 'place_id', 'name']
        });
        ac.addListener('place_changed', function() {
          var place = ac.getPlace();
          if (!place || !place.geometry || !place.geometry.location) return;
          var lat = place.geometry.location.lat();
          var lng = place.geometry.location.lng();
          map.setCenter({ lat: lat, lng: lng });
          map.setZoom(16);
          marker.setPosition({ lat: lat, lng: lng });
          marker.setVisible(true);
          postMsg({
            type: 'location',
            formattedAddress: place.formatted_address || place.name || input.value,
            latitude: lat,
            longitude: lng,
            placeId: place.place_id || null
          });
        });
      }

      postMsg({ type: 'ready' });
    }
  </script>
  <script async defer src="https://maps.googleapis.com/maps/api/js?key=${safeKey}&libraries=places&language=vi&region=VN&callback=initMap"></script>
</body>
</html>`;
}

export function GoogleMapAddressPickerModal({
  visible,
  initialValue,
  title = 'Chọn vị trí trên Google Maps',
  showLabel = true,
  showDetail = true,
  defaultLabel = 'Nhà riêng',
  onClose,
  onConfirm,
}: GoogleMapAddressPickerModalProps) {
  const webViewRef = useRef<any>(null);
  const [apiKey, setApiKey] = useState<string>(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '');
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);

  const [label, setLabel] = useState(initialValue?.label || defaultLabel);
  const [detail, setDetail] = useState(initialValue?.detail || '');
  const [picked, setPicked] = useState<{
    formattedAddress: string;
    latitude: number;
    longitude: number;
    placeId?: string | null;
  } | null>(
    initialValue
      ? {
          formattedAddress: initialValue.formattedAddress,
          latitude: initialValue.latitude,
          longitude: initialValue.longitude,
          placeId: initialValue.placeId || null,
        }
      : null,
  );

  const loadConfig = async () => {
    setLoadingConfig(true);
    setMapError(null);
    try {
      const cfg = await api.authConfig();
      const resolved = cfg.googleMapsApiKey || process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '';
      setApiKey(resolved);
    } catch {
      setApiKey(process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY || '');
    } finally {
      setLoadingConfig(false);
    }
  };

  useEffect(() => {
    if (!visible) return;
    setLabel(initialValue?.label || defaultLabel);
    setDetail(initialValue?.detail || '');
    setPicked(
      initialValue
        ? {
            formattedAddress: initialValue.formattedAddress,
            latitude: initialValue.latitude,
            longitude: initialValue.longitude,
            placeId: initialValue.placeId || null,
          }
        : null,
    );
    void loadConfig();
  }, [visible, initialValue, defaultLabel]);

  const mapHtml = useMemo(() => {
    if (!apiKey) return '';
    const lat = initialValue?.latitude ?? DEFAULT_LAT;
    const lng = initialValue?.longitude ?? DEFAULT_LNG;
    return buildMapHtml(apiKey, lat, lng, Boolean(initialValue));
  }, [apiKey, initialValue?.latitude, initialValue?.longitude]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'location') {
        setMapError(null);
        setPicked({
          formattedAddress: data.formattedAddress,
          latitude: Number(Number(data.latitude).toFixed(6)),
          longitude: Number(Number(data.longitude).toFixed(6)),
          placeId: data.placeId || null,
        });
      } else if (data.type === 'error') {
        setMapError(data.message || 'Lỗi tải Google Maps');
      }
    } catch {
      /* ignore */
    }
  };

  const handleLocateMe = async () => {
    if (!apiKey) return;
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Chưa cấp quyền vị trí', 'Hãy cấp quyền GPS để tự động định vị trên Google Maps.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      webViewRef.current?.injectJavaScript(`window.setFoodFastPin(${latitude}, ${longitude}); true;`);
    } catch {
      Alert.alert('Không thể định vị', 'Không lấy được toạ độ GPS hiện tại. Hãy thử chọn trực tiếp trên bản đồ.');
    } finally {
      setLocating(false);
    }
  };

  const handleConfirm = () => {
    if (!picked) {
      Alert.alert('Chưa chọn vị trí', 'Vui lòng chọn 1 điểm trên bản đồ Google Maps trước khi xác nhận.');
      return;
    }
    onConfirm({
      label: showLabel ? label || defaultLabel : defaultLabel,
      formattedAddress: picked.formattedAddress,
      detail: showDetail ? detail.trim() || null : null,
      latitude: picked.latitude,
      longitude: picked.longitude,
      placeId: picked.placeId || null,
    });
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <SafeAreaView style={styles.safe}>
        {/* Header */}
        <View style={styles.header}>
          <Pressable style={styles.iconBtn} onPress={onClose}>
            <Ionicons name="close" size={22} color={COLORS.text} />
          </Pressable>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {title}
          </Text>
          <Pressable style={styles.gpsBtn} onPress={handleLocateMe} disabled={locating || !apiKey}>
            {locating ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <>
                <Ionicons name="locate" size={16} color={COLORS.primary} />
                <Text style={styles.gpsText}>GPS</Text>
              </>
            )}
          </Pressable>
        </View>

        {/* Map Area */}
        <View style={styles.mapContainer}>
          {loadingConfig ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="large" color={COLORS.primary} />
              <Text style={styles.centerText}>Đang tải cấu hình Google Maps...</Text>
            </View>
          ) : !apiKey ? (
            <View style={styles.setupCard}>
              <Ionicons name="warning-outline" size={30} color="#D97706" />
              <Text style={styles.setupTitle}>Chưa cấu hình GOOGLE_MAPS_API_KEY</Text>
              <Text style={styles.setupDesc}>
                Mở Google Cloud Console, bật Maps JavaScript API, Places API và Geocoding API, sau đó dán khoá vào{' '}
                GOOGLE_MAPS_API_KEY trong file .env ở thư mục gốc và khởi động lại auth-service.
              </Text>
              <Pressable style={styles.retryBtn} onPress={loadConfig}>
                <Text style={styles.retryText}>Kiểm tra lại cấu hình</Text>
              </Pressable>
            </View>
          ) : Platform.OS === 'web' ? (
            <View style={styles.setupCard}>
              <Ionicons name="map-outline" size={30} color={COLORS.primary} />
              <Text style={styles.setupTitle}>Vui lòng mở bằng Expo Go trên điện thoại</Text>
              <Text style={styles.setupDesc}>
                Bản đồ WebView hoạt động trực tiếp trên ứng dụng di động Android / iOS. Trên máy tính hãy sử dụng bản
                Web chính (cổng 3000).
              </Text>
            </View>
          ) : (
            <NativeWebView
              ref={webViewRef}
              originWhitelist={['*']}
              source={{ html: mapHtml, baseUrl: 'http://localhost:3000' }}
              javaScriptEnabled
              domStorageEnabled
              onMessage={handleMessage}
              style={{ flex: 1 }}
            />
          )}
        </View>

        {!!mapError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorText}>{mapError}</Text>
          </View>
        )}

        {/* Bottom Sheet */}
        <View style={styles.footer}>
          {showLabel && (
            <View style={styles.labelRow}>
              {PRESET_LABELS.map((item) => {
                const active = label === item;
                return (
                  <Pressable
                    key={item}
                    style={[styles.labelChip, active && styles.labelChipActive]}
                    onPress={() => setLabel(item)}
                  >
                    <Text style={[styles.labelChipText, active && styles.labelChipTextActive]}>{item}</Text>
                  </Pressable>
                );
              })}
            </View>
          )}

          {picked ? (
            <View style={styles.pickedBox}>
              <View style={styles.pickedHead}>
                <Ionicons name="checkmark-circle" size={16} color={COLORS.success} />
                <Text style={styles.pickedTitle}>Vị trí đã ghim trên Google Maps</Text>
                <Text style={styles.coords}>
                  {picked.latitude.toFixed(4)}, {picked.longitude.toFixed(4)}
                </Text>
              </View>
              <Text style={styles.pickedAddr} numberOfLines={2}>
                {picked.formattedAddress}
              </Text>
            </View>
          ) : (
            <Text style={styles.noPickHint}>Hãy tìm kiếm hoặc chạm vào bản đồ Google Maps để ghim vị trí.</Text>
          )}

          {showDetail && (
            <TextInput
              style={styles.detailInput}
              value={detail}
              onChangeText={setDetail}
              placeholder="Chi tiết bổ sung (số tầng, toà nhà, hẻm — tuỳ chọn)"
              placeholderTextColor={COLORS.textLight}
            />
          )}

          <Pressable
            style={[styles.confirmBtn, !picked && { opacity: 0.45 }]}
            disabled={!picked}
            onPress={handleConfirm}
          >
            <Text style={styles.confirmText}>Xác nhận vị trí này</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: COLORS.card },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: 8,
  },
  iconBtn: { padding: 6 },
  headerTitle: { flex: 1, fontSize: 16, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
  },
  gpsText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  mapContainer: { flex: 1, backgroundColor: COLORS.bg },
  centerBox: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10, padding: 24 },
  centerText: { fontSize: 13, color: COLORS.textMuted, fontWeight: '600' },
  setupCard: {
    margin: 20,
    padding: 20,
    borderRadius: 16,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FDE68A',
    alignItems: 'center',
    gap: 10,
  },
  setupTitle: { fontSize: 15, fontWeight: '800', color: '#92400E', textAlign: 'center' },
  setupDesc: { fontSize: 13, color: '#92400E', textAlign: 'center', lineHeight: 19 },
  retryBtn: {
    marginTop: 4,
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 10,
  },
  retryText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  errorBanner: { backgroundColor: COLORS.dangerSoft, paddingHorizontal: 14, paddingVertical: 8 },
  errorText: { color: COLORS.danger, fontSize: 12, fontWeight: '700' },
  footer: {
    padding: 14,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.card,
  },
  labelRow: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  labelChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  labelChipActive: { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
  labelChipText: { fontSize: 12, fontWeight: '700', color: COLORS.textMuted },
  labelChipTextActive: { color: COLORS.primary },
  pickedBox: {
    backgroundColor: COLORS.successSoft,
    borderRadius: 12,
    padding: 10,
    gap: 4,
  },
  pickedHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  pickedTitle: { flex: 1, fontSize: 12, fontWeight: '800', color: COLORS.success },
  coords: { fontSize: 10, color: COLORS.success, fontWeight: '700' },
  pickedAddr: { fontSize: 13, color: COLORS.text, fontWeight: '600', lineHeight: 18 },
  noPickHint: { fontSize: 12, color: COLORS.textMuted, textAlign: 'center' },
  detailInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: COLORS.text,
    backgroundColor: COLORS.bg,
  },
  confirmBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  confirmText: { color: '#fff', fontSize: 15, fontWeight: '800' },
});
