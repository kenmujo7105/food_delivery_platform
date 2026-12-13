import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { CheckCircle2, Crosshair, ExternalLink, Loader2, MapPin, Search, X } from 'lucide-react';
import { Button, Input } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';
import { buildGoogleMapsPlaceUrl, DEFAULT_HCM_CENTER } from '@/lib/maps';
import type { MapAddressInput, MapSearchResult } from '@/types/api';

const PRESET_LABELS = ['Nhà riêng', 'Công ty', 'Cửa hàng', 'Khác'];

function createPinIcon() {
  return L.divIcon({
    className: 'foodfast-map-pin',
    html: `<div style="position:relative;width:30px;height:38px;display:flex;align-items:center;justify-content:center;">
      <svg width="30" height="38" viewBox="0 0 30 38" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter:drop-shadow(0 3px 5px rgba(0,0,0,0.32));">
        <path d="M15 0C6.716 0 0 6.716 0 15C0 25.5 15 38 15 38C15 38 30 25.5 30 15C30 6.716 23.284 0 15 0Z" fill="#EE4D2D"/>
        <circle cx="15" cy="14" r="5.5" fill="#FFFFFF"/>
      </svg>
    </div>`,
    iconSize: [30, 38],
    iconAnchor: [15, 38],
  });
}

interface MapAddressPickerProps {
  value: MapAddressInput | null;
  onChange: (next: MapAddressInput | null) => void;
  title?: string;
  required?: boolean;
  showLabel?: boolean;
  showDetail?: boolean;
  defaultLabel?: string;
  heightClass?: string;
  error?: string;
}

export function MapAddressPicker({
  value,
  onChange,
  title = 'Vị trí trên bản đồ (OpenStreetMap)',
  required = true,
  showLabel = true,
  showDetail = true,
  defaultLabel = 'Nhà riêng',
  heightClass = 'h-60',
  error,
}: MapAddressPickerProps) {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const searchBoxRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const valueRef = useRef<MapAddressInput | null>(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [label, setLabel] = useState(value?.label || defaultLabel);
  const [detail, setDetail] = useState(value?.detail || '');
  const [searchText, setSearchText] = useState(value?.formattedAddress || '');
  const [suggestions, setSuggestions] = useState<MapSearchResult[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [searching, setSearching] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [locating, setLocating] = useState(false);
  const [mapError, setMapError] = useState<string | null>(null);

  const suppressSearchRef = useRef(false);
  const labelRef = useRef(label);
  labelRef.current = label;
  const detailRef = useRef(detail);
  detailRef.current = detail;

  useEffect(() => {
    if (value?.label && value.label !== label) setLabel(value.label);
    if ((value?.detail || '') !== detail) setDetail(value?.detail || '');
    if (value?.formattedAddress && value.formattedAddress !== searchText) {
      suppressSearchRef.current = true;
      setSearchText(value.formattedAddress);
    }
  }, [value?.formattedAddress, value?.label, value?.detail]);

  // Đóng dropdown khi click ra ngoài
  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  function emitLocation(loc: {
    formattedAddress: string;
    latitude: number;
    longitude: number;
    placeId?: string | null;
  }) {
    suppressSearchRef.current = true;
    setSearchText(loc.formattedAddress);
    setMapError(null);
    onChangeRef.current({
      label: showLabel ? labelRef.current || defaultLabel : defaultLabel,
      formattedAddress: loc.formattedAddress,
      detail: showDetail ? detailRef.current.trim() || null : null,
      latitude: Number(loc.latitude.toFixed(6)),
      longitude: Number(loc.longitude.toFixed(6)),
      placeId: loc.placeId || null,
      isDefault: valueRef.current?.isDefault,
    });
  }

  function placeMarker(lat: number, lng: number, zoom = 16) {
    const map = mapRef.current;
    if (!map) return;

    if (!markerRef.current) {
      const marker = L.marker([lat, lng], {
        draggable: true,
        icon: createPinIcon(),
      }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        void reverseGeocode(pos.lat, pos.lng);
      });
      markerRef.current = marker;
    } else {
      markerRef.current.setLatLng([lat, lng]);
    }
    map.setView([lat, lng], Math.max(map.getZoom(), zoom), { animate: true });
  }

  async function reverseGeocode(lat: number, lng: number) {
    setResolving(true);
    setMapError(null);
    try {
      const res = await api.reverseMapAddress(lat, lng);
      emitLocation({
        formattedAddress: res.formattedAddress,
        latitude: lat,
        longitude: lng,
        placeId: res.placeId,
      });
    } catch {
      emitLocation({
        formattedAddress: `Vị trí bản đồ (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
        latitude: lat,
        longitude: lng,
        placeId: null,
      });
    } finally {
      setResolving(false);
    }
  }

  // Khởi tạo bản đồ Leaflet + OpenStreetMap
  useEffect(() => {
    if (!mapDivRef.current) return;

    const initialCenter: [number, number] =
      valueRef.current &&
      Number.isFinite(valueRef.current.latitude) &&
      Number.isFinite(valueRef.current.longitude)
        ? [valueRef.current.latitude, valueRef.current.longitude]
        : [DEFAULT_HCM_CENTER.lat, DEFAULT_HCM_CENTER.lng];

    const map = L.map(mapDivRef.current, {
      center: initialCenter,
      zoom: valueRef.current ? 16 : 13,
      zoomControl: true,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    mapRef.current = map;

    if (valueRef.current) {
      const marker = L.marker(initialCenter, {
        draggable: true,
        icon: createPinIcon(),
      }).addTo(map);
      marker.on('dragend', () => {
        const pos = marker.getLatLng();
        void reverseGeocode(pos.lat, pos.lng);
      });
      markerRef.current = marker;
    }

    map.on('click', (e: L.LeafletMouseEvent) => {
      const { lat, lng } = e.latlng;
      placeMarker(lat, lng, 16);
      void reverseGeocode(lat, lng);
    });

    // Fix kích thước bản đồ khi mở bên trong Modal/Drawer
    const t = window.setTimeout(() => map.invalidateSize(), 150);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(() => map.invalidateSize());
      ro.observe(mapDivRef.current);
    }

    return () => {
      window.clearTimeout(t);
      ro?.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
  }, []);

  // Đồng bộ khi value thay đổi từ bên ngoài (vd mở modal sửa địa chỉ khác)
  useEffect(() => {
    if (!mapRef.current || !value) return;
    placeMarker(value.latitude, value.longitude, 16);
  }, [value?.latitude, value?.longitude]);

  // Debounce tìm kiếm địa chỉ qua OpenStreetMap Nominatim / Photon
  useEffect(() => {
    if (suppressSearchRef.current) {
      suppressSearchRef.current = false;
      return;
    }
    const q = searchText.trim();
    if (q.length < 2) {
      setSuggestions([]);
      setShowDropdown(false);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      setSearching(true);
      try {
        const items = await api.searchMapAddress(q, 6);
        if (!cancelled) {
          setSuggestions(items);
          setShowDropdown(true);
        }
      } catch {
        if (!cancelled) {
          setSuggestions([]);
        }
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 400);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchText]);

  function handleSelectSuggestion(item: MapSearchResult) {
    setShowDropdown(false);
    setSuggestions([]);
    placeMarker(item.latitude, item.longitude, 16);
    emitLocation({
      formattedAddress: item.formattedAddress,
      latitude: item.latitude,
      longitude: item.longitude,
      placeId: item.placeId,
    });
  }

  function handleLocateMe() {
    if (!navigator.geolocation) {
      setMapError('Trình duyệt không hỗ trợ định vị GPS.');
      return;
    }
    setLocating(true);
    setMapError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const { latitude, longitude } = pos.coords;
        placeMarker(latitude, longitude, 16);
        void reverseGeocode(latitude, longitude);
      },
      () => {
        setLocating(false);
        setMapError('Không thể lấy vị trí hiện tại. Vui lòng cấp quyền vị trí hoặc chạm trực tiếp lên bản đồ.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function handleLabelChange(nextLabel: string) {
    setLabel(nextLabel);
    if (value) onChange({ ...value, label: nextLabel });
  }

  function handleDetailChange(nextDetail: string) {
    setDetail(nextDetail);
    if (value) onChange({ ...value, detail: nextDetail.trim() || null });
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-semibold text-gray-700 flex items-center gap-1.5">
          <MapPin className="h-3.5 w-3.5 text-[#EE4D2D]" />
          <span>
            {title} {required && <span className="text-[#EE4D2D]">*</span>}
          </span>
        </label>
        {value && (
          <a
            href={buildGoogleMapsPlaceUrl({
              lat: value.latitude,
              lng: value.longitude,
              address: value.formattedAddress,
            })}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-semibold text-[#EE4D2D] hover:underline inline-flex items-center gap-1"
          >
            Mở Google Maps <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      {showLabel && (
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESET_LABELS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => handleLabelChange(item)}
              className={cn(
                'px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition',
                label === item
                  ? 'border-[#EE4D2D] bg-[#FFF1EE] text-[#EE4D2D]'
                  : 'border-gray-200 bg-white text-gray-600 hover:border-gray-300',
              )}
            >
              {item}
            </button>
          ))}
        </div>
      )}

      {/* Search + GPS */}
      <div ref={searchBoxRef} className="relative">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              onFocus={() => {
                if (suggestions.length > 0) setShowDropdown(true);
              }}
              placeholder="Tìm địa chỉ (VD: 268 Lý Thường Kiệt, Quận 10, TP.HCM)..."
              className="w-full h-10 pl-9 pr-8 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#EE4D2D]/20 focus:border-[#EE4D2D]"
            />
            {searching ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#EE4D2D] absolute right-2.5 top-1/2 -translate-y-1/2" />
            ) : searchText ? (
              <button
                type="button"
                onClick={() => {
                  setSearchText('');
                  setSuggestions([]);
                  setShowDropdown(false);
                }}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            ) : null}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            loading={locating}
            onClick={handleLocateMe}
            title="Lấy vị trí hiện tại bằng GPS"
            className="shrink-0 h-10"
          >
            <Crosshair className="h-4 w-4 text-[#EE4D2D]" />
            <span className="hidden sm:inline">Vị trí hiện tại</span>
          </Button>
        </div>

        {/* Dropdown gợi ý địa chỉ */}
        {showDropdown && (
          <div className="absolute left-0 right-0 mt-1.5 bg-white rounded-xl border border-gray-200 shadow-lg z-[1000] max-h-56 overflow-y-auto divide-y divide-gray-100">
            {suggestions.length === 0 ? (
              <p className="px-3.5 py-2.5 text-xs text-gray-500">
                Không tìm thấy gợi ý. Hãy nhập thêm tên quận/thành phố hoặc chạm trực tiếp trên bản đồ.
              </p>
            ) : (
              suggestions.map((item, idx) => (
                <button
                  key={`${item.placeId || idx}-${item.latitude}`}
                  type="button"
                  onClick={() => handleSelectSuggestion(item)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-orange-50/70 transition flex items-start gap-2"
                >
                  <MapPin className="h-3.5 w-3.5 text-[#EE4D2D] shrink-0 mt-0.5" />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-gray-900 truncate">{item.shortName}</p>
                    <p className="text-[11px] text-gray-500 line-clamp-2">{item.formattedAddress}</p>
                  </div>
                </button>
              ))
            )}
          </div>
        )}
      </div>

      {/* Interactive Leaflet Map */}
      <div className="relative rounded-xl overflow-hidden border border-gray-200 bg-gray-100">
        <div ref={mapDivRef} className={cn('w-full', heightClass)} />
        {resolving && (
          <div className="absolute top-2 left-12 z-[400] bg-white/95 backdrop-blur px-2.5 py-1 rounded-lg shadow-sm border border-gray-200 text-[11px] font-semibold text-gray-700 inline-flex items-center gap-1.5">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#EE4D2D]" />
            Đang lấy địa chỉ từ bản đồ...
          </div>
        )}
        <div className="bg-gray-50 border-t border-gray-200 px-3 py-1.5 text-[11px] text-gray-500">
          Tìm địa chỉ ở ô trên, bấm GPS, hoặc chạm / kéo ghim trực tiếp trên bản đồ OpenStreetMap.
        </div>
      </div>

      {mapError && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{mapError}</p>
      )}

      {value ? (
        <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 px-3.5 py-2.5 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>Đã ghim vị trí trên bản đồ</span>
            <span className="ml-auto text-[10px] font-mono text-emerald-700">
              {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}
            </span>
          </div>
          <p className="text-emerald-900 leading-relaxed">{value.formattedAddress}</p>
        </div>
      ) : (
        <p className="text-[11px] text-gray-500">
          Chưa chọn ghim vị trí trên bản đồ. Bạn cần chọn 1 vị trí hợp lệ để tiếp tục.
        </p>
      )}

      {showDetail && (
        <Input
          label="Chi tiết bổ sung (tầng, toà nhà, hẻm — tuỳ chọn)"
          value={detail}
          onChange={(e) => handleDetailChange(e.target.value)}
          placeholder="VD: Tầng 5, P.502, cổng sau hẻm 12..."
        />
      )}

      {error && <p className="text-xs font-medium text-red-600">{error}</p>}
    </div>
  );
}
