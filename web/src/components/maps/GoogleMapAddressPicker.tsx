import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, Crosshair, ExternalLink, Info, Loader2, MapPin, Search } from 'lucide-react';
import { Button, Input } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { cn } from '@/lib/format';
import { buildGoogleMapsPlaceUrl, DEFAULT_HCM_CENTER, loadGoogleMaps } from '@/lib/google-maps';
import type { MapAddressInput } from '@/types/api';

const PRESET_LABELS = ['Nhà riêng', 'Công ty', 'Cửa hàng', 'Khác'];

interface GoogleMapAddressPickerProps {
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

export function GoogleMapAddressPicker({
  value,
  onChange,
  title = 'Vị trí trên Google Maps',
  required = true,
  showLabel = true,
  showDetail = true,
  defaultLabel = 'Nhà riêng',
  heightClass = 'h-60',
  error,
}: GoogleMapAddressPickerProps) {
  const mapDivRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const mapInstanceRef = useRef<any>(null);
  const markerInstanceRef = useRef<any>(null);
  const geocoderRef = useRef<any>(null);
  const valueRef = useRef<MapAddressInput | null>(value);
  valueRef.current = value;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const [label, setLabel] = useState(value?.label || defaultLabel);
  const [detail, setDetail] = useState(value?.detail || '');
  const [searchText, setSearchText] = useState(value?.formattedAddress || '');
  const [mapsReady, setMapsReady] = useState(false);
  const [mapsError, setMapsError] = useState<string | null>(null);
  const [resolving, setResolving] = useState(false);
  const [locating, setLocating] = useState(false);

  const labelRef = useRef(label);
  labelRef.current = label;
  const detailRef = useRef(detail);
  detailRef.current = detail;

  const { data: authConfig, isLoading: loadingConfig } = useQuery({
    queryKey: ['auth-config'],
    queryFn: api.authConfig,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const apiKey = authConfig?.googleMapsApiKey || import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  useEffect(() => {
    if (value?.label && value.label !== label) setLabel(value.label);
    if ((value?.detail || '') !== detail) setDetail(value?.detail || '');
    if (value?.formattedAddress && value.formattedAddress !== searchText) {
      setSearchText(value.formattedAddress);
    }
  }, [value?.formattedAddress, value?.label, value?.detail]);

  function emitLocation(loc: { formattedAddress: string; latitude: number; longitude: number; placeId?: string | null }) {
    setSearchText(loc.formattedAddress);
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

  function reverseGeocode(lat: number, lng: number) {
    if (!geocoderRef.current) {
      emitLocation({
        formattedAddress: `${lat.toFixed(5)}, ${lng.toFixed(5)}`,
        latitude: lat,
        longitude: lng,
        placeId: null,
      });
      return;
    }
    setResolving(true);
    geocoderRef.current.geocode({ location: { lat, lng } }, (results: any[], status: string) => {
      setResolving(false);
      if (status === 'OK' && results && results.length > 0) {
        const best = results[0];
        emitLocation({
          formattedAddress: best.formatted_address,
          latitude: lat,
          longitude: lng,
          placeId: best.place_id || null,
        });
      } else {
        emitLocation({
          formattedAddress: `Vị trí Google Maps (${lat.toFixed(5)}, ${lng.toFixed(5)})`,
          latitude: lat,
          longitude: lng,
          placeId: null,
        });
      }
    });
  }

  useEffect(() => {
    if (!apiKey || !mapDivRef.current) return;
    let cancelled = false;
    setMapsError(null);

    loadGoogleMaps(apiKey)
      .then((gmaps) => {
        if (cancelled || !mapDivRef.current || !gmaps) return;

        const initialCenter =
          valueRef.current && Number.isFinite(valueRef.current.latitude) && Number.isFinite(valueRef.current.longitude)
            ? { lat: valueRef.current.latitude, lng: valueRef.current.longitude }
            : DEFAULT_HCM_CENTER;

        const map = new gmaps.Map(mapDivRef.current, {
          center: initialCenter,
          zoom: valueRef.current ? 16 : 13,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });

        const marker = new gmaps.Marker({
          map,
          position: initialCenter,
          draggable: true,
          animation: gmaps.Animation.DROP,
          visible: Boolean(valueRef.current),
        });

        const geocoder = new gmaps.Geocoder();
        mapInstanceRef.current = map;
        markerInstanceRef.current = marker;
        geocoderRef.current = geocoder;

        map.addListener('click', (e: any) => {
          const lat = e.latLng.lat();
          const lng = e.latLng.lng();
          marker.setPosition({ lat, lng });
          marker.setVisible(true);
          map.panTo({ lat, lng });
          reverseGeocode(lat, lng);
        });

        marker.addListener('dragend', () => {
          const pos = marker.getPosition();
          if (!pos) return;
          reverseGeocode(pos.lat(), pos.lng());
        });

        if (searchInputRef.current && gmaps.places?.Autocomplete) {
          const autocomplete = new gmaps.places.Autocomplete(searchInputRef.current, {
            componentRestrictions: { country: 'vn' },
            fields: ['formatted_address', 'geometry', 'place_id', 'name'],
          });

          autocomplete.addListener('place_changed', () => {
            const place = autocomplete.getPlace();
            const loc = place?.geometry?.location;
            if (!loc) return;
            const lat = loc.lat();
            const lng = loc.lng();
            const addr = place.formatted_address || place.name || searchInputRef.current?.value || '';
            map.setCenter({ lat, lng });
            map.setZoom(16);
            marker.setPosition({ lat, lng });
            marker.setVisible(true);
            emitLocation({
              formattedAddress: addr,
              latitude: lat,
              longitude: lng,
              placeId: place.place_id || null,
            });
          });
        }

        setMapsReady(true);
      })
      .catch((err: any) => {
        if (!cancelled) {
          setMapsError(err?.message || 'Không thể khởi tạo Google Maps');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [apiKey]);

  // Đồng bộ khi value được nạp từ ngoài (ví dụ mở modal sửa địa chỉ)
  useEffect(() => {
    if (!mapsReady || !mapInstanceRef.current || !markerInstanceRef.current || !value) return;
    const pos = { lat: value.latitude, lng: value.longitude };
    markerInstanceRef.current.setPosition(pos);
    markerInstanceRef.current.setVisible(true);
    mapInstanceRef.current.panTo(pos);
    mapInstanceRef.current.setZoom(16);
  }, [mapsReady, value?.latitude, value?.longitude]);

  function handleLocateMe() {
    if (!navigator.geolocation) {
      setMapsError('Trình duyệt không hỗ trợ định vị GPS.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        if (mapInstanceRef.current && markerInstanceRef.current) {
          mapInstanceRef.current.setCenter({ lat, lng });
          mapInstanceRef.current.setZoom(16);
          markerInstanceRef.current.setPosition({ lat, lng });
          markerInstanceRef.current.setVisible(true);
        }
        reverseGeocode(lat, lng);
      },
      () => {
        setLocating(false);
        setMapsError('Không thể lấy vị trí hiện tại. Vui lòng cấp quyền vị trí cho trình duyệt.');
      },
      { enableHighAccuracy: true, timeout: 10000 },
    );
  }

  function handleLabelChange(nextLabel: string) {
    setLabel(nextLabel);
    if (value) {
      onChange({ ...value, label: nextLabel });
    }
  }

  function handleDetailChange(nextDetail: string) {
    setDetail(nextDetail);
    if (value) {
      onChange({ ...value, detail: nextDetail.trim() || null });
    }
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
            href={buildGoogleMapsPlaceUrl({ lat: value.latitude, lng: value.longitude, address: value.formattedAddress })}
            target="_blank"
            rel="noreferrer"
            className="text-[11px] font-semibold text-[#EE4D2D] hover:underline inline-flex items-center gap-1"
          >
            Xem trên Google Maps <ExternalLink className="h-3 w-3" />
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

      {loadingConfig ? (
        <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 flex items-center justify-center gap-2 text-xs text-gray-500">
          <Loader2 className="h-4 w-4 animate-spin text-[#EE4D2D]" />
          Đang tải cấu hình Google Maps...
        </div>
      ) : !apiKey ? (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 space-y-2">
          <div className="flex items-start gap-2">
            <Info className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold">Chưa cấu hình Google Maps API Key</p>
              <p className="text-[11px] leading-relaxed text-amber-800">
                Để chọn vị trí trực tiếp trên Google Maps, hãy mở Google Cloud Console, bật{' '}
                <strong>Maps JavaScript API</strong>, <strong>Places API</strong>, <strong>Geocoding API</strong>, sau đó
                dán khoá vào <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">GOOGLE_MAPS_API_KEY=...</code>{' '}
                trong file <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">.env</code> và chạy{' '}
                <code className="font-mono bg-amber-100 px-1 py-0.5 rounded">docker compose up -d auth-service</code>.
              </p>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-2.5">
          {/* Search Autocomplete + GPS */}
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Search className="h-4 w-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                ref={searchInputRef}
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Tìm kiếm địa chỉ trên Google Maps (VD: 268 Lý Thường Kiệt, Q.10)..."
                className="w-full h-10 pl-9 pr-3 rounded-xl border border-gray-200 bg-white text-xs text-gray-900 placeholder:text-gray-400 focus:outline-none focus:ring-2 focus:ring-[#EE4D2D]/20 focus:border-[#EE4D2D]"
              />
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

          {/* Interactive Google Map */}
          <div className="relative rounded-xl overflow-hidden border border-gray-200 bg-gray-100">
            <div ref={mapDivRef} className={cn('w-full', heightClass)} />
            {(!mapsReady || resolving) && (
              <div className="absolute top-2 left-2 bg-white/95 backdrop-blur px-2.5 py-1 rounded-lg shadow-sm border border-gray-200 text-[11px] font-semibold text-gray-700 inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#EE4D2D]" />
                {resolving ? 'Đang lấy địa chỉ từ Google Maps...' : 'Đang tải bản đồ Google Maps...'}
              </div>
            )}
            <div className="bg-gray-50 border-t border-gray-200 px-3 py-1.5 text-[11px] text-gray-500">
              Chọn từ gợi ý tìm kiếm, hoặc chạm / kéo ghim trực tiếp trên bản đồ để định vị chính xác.
            </div>
          </div>
        </div>
      )}

      {mapsError && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{mapsError}</p>
      )}

      {value ? (
        <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 px-3.5 py-2.5 text-xs space-y-1">
          <div className="flex items-center gap-1.5 font-bold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>Đã ghim vị trí Google Maps</span>
            <span className="ml-auto text-[10px] font-mono text-emerald-700">
              {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}
            </span>
          </div>
          <p className="text-emerald-900 leading-relaxed">{value.formattedAddress}</p>
        </div>
      ) : (
        <p className="text-[11px] text-gray-500">
          Chưa chọn ghim vị trí trên Google Maps. Bạn cần chọn 1 vị trí hợp lệ trên bản đồ để tiếp tục.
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
