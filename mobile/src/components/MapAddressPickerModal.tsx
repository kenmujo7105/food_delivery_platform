import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Platform,
  Pressable,
  ScrollView,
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
import type { MapAddressInput, MapSearchResult } from '@/types/api';

const NativeWebView = WebView as unknown as React.ComponentType<any>;

const PRESET_LABELS = ['Nhà riêng', 'Công ty', 'Cửa hàng', 'Khác'];
const DEFAULT_LAT = 10.7769;
const DEFAULT_LNG = 106.7009;

interface MapAddressPickerModalProps {
  visible: boolean;
  initialValue?: MapAddressInput | null;
  title?: string;
  showLabel?: boolean;
  showDetail?: boolean;
  defaultLabel?: string;
  onClose: () => void;
  onConfirm: (value: MapAddressInput) => void;
}

function buildLeafletHtml(initialLat: number, initialLng: number, hasInitialPin: boolean) {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    html, body, #map { width: 100%; height: 100%; overflow: hidden; background: #F3F4F6; }
    #hint {
      position: absolute; bottom: 10px; left: 10px; right: 10px; z-index: 600;
      background: rgba(255,255,255,0.95); border-radius: 10px; padding: 8px 12px;
      font-size: 12px; color: #4B5563; text-align: center;
      box-shadow: 0 2px 8px rgba(0,0,0,0.12); pointer-events: none;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <div id="hint">Chạm vào bản đồ hoặc kéo ghim cam để chọn vị trí chính xác</div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    function postMsg(payload) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    }

    var pinIcon = L.divIcon({
      className: 'foodfast-pin',
      html: '<svg width="32" height="40" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 5px rgba(0,0,0,0.35));"><path d="M15 0C6.716 0 0 6.716 0 15C0 25.5 15 38 15 38C15 38 30 25.5 30 15C30 6.716 23.284 0 15 0Z" fill="#EE4D2D"/><circle cx="15" cy="14" r="5.5" fill="#FFFFFF"/></svg>',
      iconSize: [32, 40],
      iconAnchor: [16, 40]
    });

    var map = L.map('map', {
      center: [${initialLat}, ${initialLng}],
      zoom: ${hasInitialPin ? 16 : 13},
      zoomControl: true
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19
    }).addTo(map);

    var marker = null;

    function attachMarker(lat, lng, shouldEmit) {
      if (!marker) {
        marker = L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(map);
        marker.on('dragend', function() {
          var pos = marker.getLatLng();
          postMsg({ type: 'pin_moved', latitude: pos.lat, longitude: pos.lng });
        });
      } else {
        marker.setLatLng([lat, lng]);
      }
      map.setView([lat, lng], Math.max(map.getZoom(), 16), { animate: true });
      if (shouldEmit) {
        postMsg({ type: 'pin_moved', latitude: lat, longitude: lng });
      }
    }

    if (${hasInitialPin ? 'true' : 'false'}) {
      attachMarker(${initialLat}, ${initialLng}, false);
    }

    map.on('click', function(e) {
      attachMarker(e.latlng.lat, e.latlng.lng, true);
    });

    window.setFoodFastPin = function(lat, lng) {
      attachMarker(Number(lat), Number(lng), false);
    };

    postMsg({ type: 'ready' });
  </script>
</body>
</html>`;
}

export function MapAddressPickerModal({
  visible,
  initialValue,
  title = 'Chọn vị trí trên bản đồ',
  showLabel = true,
  showDetail = true,
  defaultLabel = 'Nhà riêng',
  onClose,
  onConfirm,
}: MapAddressPickerModalProps) {
  const webViewRef = useRef<any>(null);
  const suppressSearchRef = useRef(false);

  const [searchText, setSearchText] = useState(initialValue?.formattedAddress || '');
  const [suggestions, setSuggestions] = useState<MapSearchResult[]>([]);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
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

  useEffect(() => {
    if (!visible) return;
    suppressSearchRef.current = true;
    setSearchText(initialValue?.formattedAddress || '');
    setSuggestions([]);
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
  }, [visible, initialValue, defaultLabel]);

  // Debounce tìm kiếm địa chỉ tiếng Việt qua backend proxy OpenStreetMap
  useEffect(() => {
    if (!visible) return;
    if (suppressSearchRef.current) {
      suppressSearchRef.current = false;
      return;
    }
    const q = searchText.trim();
    if (q.length < 2) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      try {
        const res = await api.searchMapAddress(q, 6);
        if (!cancelled) setSuggestions(res);
      } catch {
        if (!cancelled) setSuggestions([]);
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 450);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchText, visible]);

  const mapHtml = useMemo(() => {
    const lat = initialValue?.latitude ?? DEFAULT_LAT;
    const lng = initialValue?.longitude ?? DEFAULT_LNG;
    return buildLeafletHtml(lat, lng, Boolean(initialValue));
  }, [initialValue?.latitude, initialValue?.longitude]);

  const reverseGeocode = async (lat: number, lng: number) => {
    setResolving(true);
    try {
      const res = await api.reverseMapAddress(lat, lng);
      suppressSearchRef.current = true;
      setSearchText(res.formattedAddress);
      setPicked({
        formattedAddress: res.formattedAddress,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        placeId: res.placeId || null,
      });
    } catch {
      setPicked({
        formattedAddress: `Vị trí bản đồ (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        latitude: Number(lat.toFixed(6)),
        longitude: Number(lng.toFixed(6)),
        placeId: null,
      });
    } finally {
      setResolving(false);
    }
  };

  const handleSelectSuggestion = (item: MapSearchResult) => {
    suppressSearchRef.current = true;
    setSearchText(item.formattedAddress);
    setSuggestions([]);
    setPicked({
      formattedAddress: item.formattedAddress,
      latitude: Number(item.latitude.toFixed(6)),
      longitude: Number(item.longitude.toFixed(6)),
      placeId: item.placeId || null,
    });
    webViewRef.current?.injectJavaScript(
      `window.setFoodFastPin && window.setFoodFastPin(${item.latitude}, ${item.longitude}); true;`,
    );
  };

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data);
      if (data.type === 'pin_moved' && typeof data.latitude === 'number' && typeof data.longitude === 'number') {
        setSuggestions([]);
        void reverseGeocode(data.latitude, data.longitude);
      }
    } catch {
      /* ignore */
    }
  };

  const handleLocateMe = async () => {
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Chưa cấp quyền vị trí', 'Hãy cấp quyền GPS để tự động định vị trên bản đồ.');
        return;
      }
      const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
      const { latitude, longitude } = pos.coords;
      webViewRef.current?.injectJavaScript(
        `window.setFoodFastPin && window.setFoodFastPin(${latitude}, ${longitude}); true;`,
      );
      await reverseGeocode(latitude, longitude);
    } catch {
      Alert.alert('Không thể định vị', 'Không lấy được toạ độ GPS hiện tại. Hãy thử chạm trực tiếp trên bản đồ.');
    } finally {
      setLocating(false);
    }
  };

  const handleConfirm = () => {
    if (!picked) {
      Alert.alert('Chưa chọn vị trí', 'Vui lòng tìm địa chỉ hoặc chạm vào bản đồ để ghim vị trí.');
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
          <Pressable style={styles.gpsBtn} onPress={handleLocateMe} disabled={locating}>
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

        {/* Native Search Bar */}
        <View style={styles.searchBarWrap}>
          <View style={styles.searchInputRow}>
            <Ionicons name="search" size={18} color={COLORS.textLight} />
            <TextInput
              style={styles.searchInput}
              value={searchText}
              onChangeText={setSearchText}
              placeholder="Tìm địa chỉ (VD: 268 Lý Thường Kiệt, Q.10)..."
              placeholderTextColor={COLORS.textLight}
              returnKeyType="search"
            />
            {searching ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : searchText.length > 0 ? (
              <Pressable
                onPress={() => {
                  setSearchText('');
                  setSuggestions([]);
                }}
              >
                <Ionicons name="close-circle" size={18} color={COLORS.textLight} />
              </Pressable>
            ) : null}
          </View>

          {suggestions.length > 0 && (
            <ScrollView style={styles.suggestionsBox} keyboardShouldPersistTaps="handled">
              {suggestions.map((item, idx) => (
                <Pressable
                  key={`${item.placeId || idx}-${item.latitude}`}
                  style={styles.suggestionItem}
                  onPress={() => handleSelectSuggestion(item)}
                >
                  <Ionicons name="location" size={16} color={COLORS.primary} style={{ marginTop: 2 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.suggTitle} numberOfLines={1}>
                      {item.shortName}
                    </Text>
                    <Text style={styles.suggAddr} numberOfLines={2}>
                      {item.formattedAddress}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          )}
        </View>

        {/* Map Area */}
        <View style={styles.mapContainer}>
          {Platform.OS === 'web' ? (
            <View style={styles.webFallback}>
              <Ionicons name="map-outline" size={32} color={COLORS.primary} />
              <Text style={styles.webFallbackTitle}>Hãy chọn từ ô tìm kiếm phía trên hoặc mở bằng Expo Go</Text>
              <Text style={styles.webFallbackDesc}>
                Bản đồ tương tác WebView hoạt động trực tiếp trên ứng dụng Android / iOS.
              </Text>
            </View>
          ) : (
            <NativeWebView
              ref={webViewRef}
              originWhitelist={['*']}
              source={{ html: mapHtml }}
              javaScriptEnabled
              domStorageEnabled
              onMessage={handleMessage}
              style={{ flex: 1 }}
            />
          )}

          {resolving && (
            <View style={styles.resolvingBadge}>
              <ActivityIndicator size="small" color={COLORS.primary} />
              <Text style={styles.resolvingText}>Đang lấy địa chỉ...</Text>
            </View>
          )}
        </View>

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
                <Text style={styles.pickedTitle}>Vị trí đã ghim trên bản đồ</Text>
                <Text style={styles.coords}>
                  {picked.latitude.toFixed(4)}, {picked.longitude.toFixed(4)}
                </Text>
              </View>
              <Text style={styles.pickedAddr} numberOfLines={2}>
                {picked.formattedAddress}
              </Text>
            </View>
          ) : (
            <Text style={styles.noPickHint}>Hãy tìm kiếm hoặc chạm vào bản đồ OpenStreetMap để ghim vị trí.</Text>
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
  searchBarWrap: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.card,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    zIndex: 20,
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: COLORS.bg,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.text },
  suggestionsBox: {
    maxHeight: 180,
    marginTop: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 12,
    backgroundColor: COLORS.card,
  },
  suggestionItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  suggTitle: { fontSize: 13, fontWeight: '800', color: COLORS.text },
  suggAddr: { fontSize: 11, color: COLORS.textMuted, marginTop: 2 },
  mapContainer: { flex: 1, backgroundColor: COLORS.bg, position: 'relative' },
  resolvingBadge: {
    position: 'absolute',
    top: 10,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.95)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  resolvingText: { fontSize: 12, fontWeight: '700', color: COLORS.text },
  webFallback: {
    margin: 20,
    padding: 20,
    borderRadius: 16,
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    gap: 8,
  },
  webFallbackTitle: { fontSize: 14, fontWeight: '800', color: COLORS.text, textAlign: 'center' },
  webFallbackDesc: { fontSize: 12, color: COLORS.textMuted, textAlign: 'center' },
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
