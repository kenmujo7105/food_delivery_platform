import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';
import { COLORS } from '@/constants/foodTheme';

const NativeWebView = WebView as unknown as React.ComponentType<any>;

export interface MobileTrackingPoint {
  lat?: number | null;
  lng?: number | null;
  name?: string | null;
  address?: string | null;
}

export interface MobileTrackingShipper {
  lat: number;
  lng: number;
  heading?: number | null;
  source?: string;
}

interface LiveTrackingWebViewProps {
  restaurant?: MobileTrackingPoint | null;
  customer?: MobileTrackingPoint | null;
  shipper?: MobileTrackingShipper | null;
  route?: [number, number][] | null;
  geofenceMeters?: number;
  showGeofenceCircle?: boolean;
  height?: number;
  animationDurationMs?: number;
}

function buildTrackingHtml() {
  return `<!doctype html>
<html lang="vi">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    html, body, #map { width: 100%; height: 100%; overflow: hidden; background: #F3F4F6; }
    #recenter {
      position: absolute; top: 8px; right: 8px; z-index: 500;
      background: rgba(255,255,255,0.95); border: 1px solid #E5E7EB; border-radius: 8px;
      padding: 5px 9px; font-size: 11px; font-weight: 700; color: #374151;
      box-shadow: 0 2px 6px rgba(0,0,0,0.1);
    }
    #legend {
      position: absolute; bottom: 8px; left: 8px; z-index: 500;
      background: rgba(255,255,255,0.92); border: 1px solid #E5E7EB; border-radius: 8px;
      padding: 4px 8px; font-size: 10px; font-weight: 700; color: #374151;
      display: flex; gap: 8px; align-items: center; pointer-events: none;
    }
    .dot { width: 7px; height: 7px; border-radius: 999px; display: inline-block; margin-right: 3px; }
    @keyframes pulseRing {
      0% { transform: scale(0.9); opacity: 0.7; }
      70% { transform: scale(1.45); opacity: 0; }
      100% { transform: scale(1.45); opacity: 0; }
    }
    .pulse { animation: pulseRing 1.7s ease-out infinite; }
  </style>
</head>
<body>
  <div id="map"></div>
  <button id="recenter" type="button">Căn giữa</button>
  <div id="legend">
    <span><i class="dot" style="background:#EE4D2D;"></i>Quán</span>
    <span><i class="dot" style="background:#111827;"></i>Shipper</span>
    <span><i class="dot" style="background:#059669;"></i>Khách</span>
  </div>
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script>
    function postMsg(payload) {
      if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
        window.ReactNativeWebView.postMessage(JSON.stringify(payload));
      }
    }

    function isCoord(lat, lng) {
      return typeof lat === 'number' && typeof lng === 'number' && isFinite(lat) && isFinite(lng);
    }

    function toRad(d) { return d * Math.PI / 180; }
    function haversine(aLat, aLng, bLat, bLng) {
      var dLat = toRad(bLat - aLat);
      var dLng = toRad(bLng - aLng);
      var a = Math.sin(dLat/2)*Math.sin(dLat/2) +
              Math.cos(toRad(aLat))*Math.cos(toRad(bLat))*Math.sin(dLng/2)*Math.sin(dLng/2);
      return 6371000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
    }

    function splitRoute(route, pos) {
      if (!route || route.length < 2) return { traveled: [], remaining: route || [] };
      var lat = pos[0], lng = pos[1];
      var cosLat = Math.cos(toRad(lat));
      var bestDist = Infinity, bestSeg = 0, bestProj = route[0];
      for (var i = 0; i < route.length - 1; i++) {
        var a = route[i], b = route[i + 1];
        var ax = (a[1] - lng) * cosLat, ay = a[0] - lat;
        var bx = (b[1] - lng) * cosLat, by = b[0] - lat;
        var abx = bx - ax, aby = by - ay;
        var lenSq = abx * abx + aby * aby;
        var t = lenSq > 1e-16 ? Math.max(0, Math.min(1, -(ax * abx + ay * aby) / lenSq)) : 0;
        var pLat = a[0] + (b[0] - a[0]) * t;
        var pLng = a[1] + (b[1] - a[1]) * t;
        var d = haversine(lat, lng, pLat, pLng);
        if (d < bestDist) {
          bestDist = d; bestSeg = i; bestProj = [pLat, pLng];
        }
      }
      return {
        traveled: route.slice(0, bestSeg + 1).concat([bestProj]),
        remaining: [bestProj].concat(route.slice(bestSeg + 1))
      };
    }

    var map = L.map('map', { center: [10.7769, 106.7009], zoom: 14, zoomControl: false });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OSM', maxZoom: 19
    }).addTo(map);

    var restaurantIcon = L.divIcon({
      className: 'ff-m',
      html: '<div style="width:30px;height:30px;border-radius:999px;background:#EE4D2D;border:2px solid #fff;box-shadow:0 2px 8px rgba(238,77,45,0.45);display:flex;align-items:center;justify-content:center;font-size:15px;">🏪</div>',
      iconSize: [30, 30], iconAnchor: [15, 15]
    });
    var customerIcon = L.divIcon({
      className: 'ff-m',
      html: '<div style="width:30px;height:30px;border-radius:999px;background:#059669;border:2px solid #fff;box-shadow:0 2px 8px rgba(5,150,105,0.45);display:flex;align-items:center;justify-content:center;font-size:14px;">📍</div>',
      iconSize: [30, 30], iconAnchor: [15, 15]
    });
    function shipperIcon(heading) {
      return L.divIcon({
        className: 'ff-s',
        html: '<div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;">' +
              '<span class="pulse" style="position:absolute;inset:2px;border-radius:999px;background:rgba(238,77,45,0.28);"></span>' +
              '<div class="heading-ring" style="position:absolute;inset:0;transform:rotate(' + (heading || 0) + 'deg);transition:transform 0.35s ease;">' +
                '<div style="position:absolute;top:-2px;left:50%;transform:translateX(-50%);width:0;height:0;border-left:4px solid transparent;border-right:4px solid transparent;border-bottom:7px solid #111827;"></div>' +
              '</div>' +
              '<div style="position:relative;width:30px;height:30px;border-radius:999px;background:#111827;border:2px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;font-size:15px;">🛵</div>' +
              '</div>',
        iconSize: [40, 40], iconAnchor: [20, 20]
      });
    }

    var restMarker = null, custMarker = null, geoCircle = null, shipMarker = null;
    var traveledLine = null, remainingLine = null;
    var currentRoute = null, renderedPos = null, rafId = null, hasFitted = false;
    var lastState = null;

    function fitAll() {
      var pts = [];
      if (currentRoute && currentRoute.length >= 2) {
        for (var i = 0; i < currentRoute.length; i++) pts.push(currentRoute[i]);
      }
      if (lastState && lastState.restaurant && isCoord(lastState.restaurant.lat, lastState.restaurant.lng)) {
        pts.push([lastState.restaurant.lat, lastState.restaurant.lng]);
      }
      if (lastState && lastState.customer && isCoord(lastState.customer.lat, lastState.customer.lng)) {
        pts.push([lastState.customer.lat, lastState.customer.lng]);
      }
      if (renderedPos) pts.push(renderedPos);
      if (pts.length >= 2) {
        map.fitBounds(L.latLngBounds(pts), { padding: [26, 26], maxZoom: 16 });
        hasFitted = true;
      } else if (pts.length === 1) {
        map.setView(pts[0], 15);
        hasFitted = true;
      }
    }

    document.getElementById('recenter').addEventListener('click', fitAll);

    window.updateTrackingState = function(state) {
      lastState = state;
      currentRoute = Array.isArray(state.route) && state.route.length >= 2 ? state.route : null;

      if (state.restaurant && isCoord(state.restaurant.lat, state.restaurant.lng)) {
        var rPos = [state.restaurant.lat, state.restaurant.lng];
        if (!restMarker) restMarker = L.marker(rPos, { icon: restaurantIcon, zIndexOffset: 200 }).addTo(map);
        else restMarker.setLatLng(rPos);
      }

      if (state.customer && isCoord(state.customer.lat, state.customer.lng)) {
        var cPos = [state.customer.lat, state.customer.lng];
        if (!custMarker) custMarker = L.marker(cPos, { icon: customerIcon, zIndexOffset: 200 }).addTo(map);
        else custMarker.setLatLng(cPos);

        if (state.showGeofenceCircle && state.geofenceMeters > 0) {
          if (!geoCircle) {
            geoCircle = L.circle(cPos, {
              radius: state.geofenceMeters,
              color: '#059669', weight: 1.5, dashArray: '4,4', fillColor: '#10B981', fillOpacity: 0.12
            }).addTo(map);
          } else {
            geoCircle.setLatLng(cPos).setRadius(state.geofenceMeters);
          }
        }
      }

      if (currentRoute) {
        var basePos = renderedPos || (state.shipper && isCoord(state.shipper.lat, state.shipper.lng) ? [state.shipper.lat, state.shipper.lng] : null);
        var seg = basePos ? splitRoute(currentRoute, basePos) : { traveled: [], remaining: currentRoute };
        if (!traveledLine) {
          traveledLine = L.polyline(seg.traveled, { color: '#94A3B8', weight: 4, opacity: 0.75, dashArray: '5,5' }).addTo(map);
        } else {
          traveledLine.setLatLngs(seg.traveled);
        }
        if (!remainingLine) {
          remainingLine = L.polyline(seg.remaining, { color: '#EE4D2D', weight: 5, opacity: 0.9 }).addTo(map);
        } else {
          remainingLine.setLatLngs(seg.remaining);
        }
      }

      if (state.shipper && isCoord(state.shipper.lat, state.shipper.lng)) {
        var target = [state.shipper.lat, state.shipper.lng];
        var heading = typeof state.shipper.heading === 'number' && isFinite(state.shipper.heading) ? state.shipper.heading : 0;

        if (!shipMarker) {
          shipMarker = L.marker(target, { icon: shipperIcon(heading), zIndexOffset: 500 }).addTo(map);
          renderedPos = target;
          if (currentRoute) {
            var s0 = splitRoute(currentRoute, target);
            traveledLine && traveledLine.setLatLngs(s0.traveled);
            remainingLine && remainingLine.setLatLngs(s0.remaining);
          }
        } else {
          var el = shipMarker.getElement();
          var ring = el && el.querySelector('.heading-ring');
          if (ring) ring.style.transform = 'rotate(' + heading + 'deg)';

          var from = renderedPos || target;
          if (Math.abs(from[0] - target[0]) > 1e-7 || Math.abs(from[1] - target[1]) > 1e-7) {
            if (rafId) cancelAnimationFrame(rafId);
            var start = performance.now();
            var dur = Math.max(250, state.animationDurationMs || 1100);
            function animate(now) {
              var rawT = Math.min(1, (now - start) / dur);
              var t = 1 - Math.pow(1 - rawT, 3);
              var cur = [from[0] + (target[0] - from[0]) * t, from[1] + (target[1] - from[1]) * t];
              shipMarker.setLatLng(cur);
              renderedPos = cur;
              if (currentRoute) {
                var sp = splitRoute(currentRoute, cur);
                traveledLine && traveledLine.setLatLngs(sp.traveled);
                remainingLine && remainingLine.setLatLngs(sp.remaining);
              }
              if (rawT < 1) rafId = requestAnimationFrame(animate);
              else rafId = null;
            }
            rafId = requestAnimationFrame(animate);
          }
        }
      }

      if (!hasFitted) fitAll();
    };

    postMsg({ type: 'ready' });
  </script>
</body>
</html>`;
}

export function LiveTrackingWebView({
  restaurant,
  customer,
  shipper,
  route,
  geofenceMeters = 150,
  showGeofenceCircle = false,
  height = 240,
  animationDurationMs = 1100,
}: LiveTrackingWebViewProps) {
  const webViewRef = useRef<any>(null);
  const [ready, setReady] = useState(false);

  const html = useMemo(() => buildTrackingHtml(), []);

  const payload = useMemo(
    () => ({
      restaurant: restaurant || null,
      customer: customer || null,
      shipper: shipper || null,
      route: route || null,
      geofenceMeters,
      showGeofenceCircle,
      animationDurationMs,
    }),
    [restaurant, customer, shipper, route, geofenceMeters, showGeofenceCircle, animationDurationMs],
  );

  useEffect(() => {
    if (!ready || !webViewRef.current) return;
    const js = `window.updateTrackingState && window.updateTrackingState(${JSON.stringify(payload)}); true;`;
    webViewRef.current.injectJavaScript(js);
  }, [ready, payload]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const msg = JSON.parse(event.nativeEvent.data);
      if (msg?.type === 'ready') {
        setReady(true);
      }
    } catch {
      // ignore
    }
  };

  if (Platform.OS === 'web') {
    return (
      <View style={[styles.fallbackBox, { height }]}>
        <Text style={styles.fallbackText}>
          Bản đồ theo dõi trực tiếp hoạt động trên ứng dụng Android / iOS hoặc Web Client.
        </Text>
      </View>
    );
  }

  return (
    <View style={[styles.container, { height }]}>
      <NativeWebView
        ref={webViewRef}
        source={{ html }}
        style={styles.webview}
        javaScriptEnabled
        domStorageEnabled
        originWhitelist={['*']}
        nestedScrollEnabled
        scrollEnabled={false}
        onMessage={handleMessage}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#F3F4F6',
  },
  webview: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  fallbackBox: {
    width: '100%',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: '#F9FAFB',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 16,
  },
  fallbackText: {
    fontSize: 12,
    color: COLORS.textMuted,
    textAlign: 'center',
  },
});
