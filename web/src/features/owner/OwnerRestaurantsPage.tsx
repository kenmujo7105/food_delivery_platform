import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit2, ExternalLink, MapPin, Plus, Store, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import { RestaurantStatusBadge } from '@/components/common/StatusBadge';
import { GoogleMapAddressPicker } from '@/components/maps/GoogleMapAddressPicker';
import { Button, Card, EmptyState, ErrorState, Input, Modal, Skeleton, Switch, Textarea } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { formatVnd } from '@/lib/format';
import { buildGoogleMapsPlaceUrl } from '@/lib/google-maps';
import { FALLBACK_FOOD_IMAGE, resolveRestaurantMedia } from '@/lib/media';
import type { MapAddressInput, Restaurant } from '@/types/api';

interface RestaurantFormState {
  name: string;
  description: string;
  address: string;
  phone: string;
  imageUrl: string;
  cuisinesText: string;
  deliveryFee: string;
  minOrder: string;
  estimatedDeliveryMinutes: string;
}

const EMPTY_FORM: RestaurantFormState = {
  name: '',
  description: '',
  address: '',
  phone: '',
  imageUrl: '',
  cuisinesText: 'Món Việt',
  deliveryFee: '15000',
  minOrder: '0',
  estimatedDeliveryMinutes: '25',
};

export function OwnerRestaurantsPage() {
  const qc = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Restaurant | null>(null);
  const [form, setForm] = useState<RestaurantFormState>(EMPTY_FORM);
  const [mapAddress, setMapAddress] = useState<MapAddressInput | null>(null);

  const { data: restaurants = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['my-restaurants'],
    queryFn: api.myRestaurants,
  });

  const toggleOpen = useMutation({
    mutationFn: ({ id, isOpen }: { id: string; isOpen: boolean }) => api.toggleRestaurantOpen(id, isOpen),
    onSuccess: (updated) => {
      qc.invalidateQueries({ queryKey: ['my-restaurants'] });
      toast.success(`${updated.name}: ${updated.isOpen ? 'Đã mở cửa nhận đơn' : 'Đã tạm đóng cửa'}`);
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể đổi trạng thái quán'),
  });

  const saveRestaurant = useMutation({
    mutationFn: () => {
      const cuisines = form.cuisinesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const payload = {
        name: form.name.trim(),
        description: form.description.trim() || undefined,
        address: (mapAddress?.formattedAddress || form.address).trim(),
        latitude: mapAddress?.latitude ?? null,
        longitude: mapAddress?.longitude ?? null,
        placeId: mapAddress?.placeId ?? null,
        phone: form.phone.trim() || undefined,
        imageUrl: form.imageUrl.trim() || undefined,
        cuisines,
        deliveryFee: Math.max(0, parseInt(form.deliveryFee, 10) || 0),
        minOrder: Math.max(0, parseInt(form.minOrder, 10) || 0),
        estimatedDeliveryMinutes: Math.max(5, parseInt(form.estimatedDeliveryMinutes, 10) || 25),
      };
      return editing ? api.updateRestaurant(editing.id, payload) : api.createRestaurant(payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['my-restaurants'] });
      setModalOpen(false);
      toast.success(
        editing
          ? 'Đã cập nhật thông tin nhà hàng'
          : 'Đã gửi đăng ký nhà hàng mới! Quán đang ở trạng thái Chờ Admin duyệt.',
      );
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể lưu nhà hàng'),
  });

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setMapAddress(null);
    setModalOpen(true);
  }

  function openEdit(r: Restaurant) {
    setEditing(r);
    setForm({
      name: r.name,
      description: r.description || '',
      address: r.address,
      phone: r.phone || '',
      imageUrl: r.imageUrl || '',
      cuisinesText: (r.cuisines || []).join(', '),
      deliveryFee: String(r.deliveryFee ?? 15000),
      minOrder: String(r.minOrder ?? 0),
      estimatedDeliveryMinutes: String(r.estimatedDeliveryMinutes ?? 25),
    });
    setMapAddress(
      typeof r.latitude === 'number' && typeof r.longitude === 'number'
        ? {
            label: 'Cửa hàng',
            formattedAddress: r.address,
            latitude: r.latitude,
            longitude: r.longitude,
            placeId: r.placeId || null,
          }
        : null,
    );
    setModalOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (form.name.trim().length < 2) {
      toast.error('Tên quán tối thiểu 2 ký tự');
      return;
    }
    if (!mapAddress || mapAddress.formattedAddress.trim().length < 5) {
      toast.error('Vui lòng chọn địa chỉ quán trên Google Maps');
      return;
    }
    if (form.phone && !/^[0-9+]{9,15}$/.test(form.phone.trim())) {
      toast.error('SĐT phải gồm 9–15 chữ số');
      return;
    }
    saveRestaurant.mutate();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-gray-900">Nhà hàng & Thực đơn</h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Quản lý đóng/mở quán, thông tin cửa hàng và thực đơn món ăn của bạn.
          </p>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Đăng ký nhà hàng mới
        </Button>
      </div>

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 3 }).map((_, i) => (
            <Skeleton key={i} className="h-72 w-full" />
          ))}
        </div>
      ) : isError ? (
        <ErrorState message={(error as Error)?.message || 'Không thể tải danh sách quán'} onRetry={refetch} />
      ) : restaurants.length === 0 ? (
        <EmptyState
          icon={<Store className="h-6 w-6" />}
          title="Bạn chưa có nhà hàng nào"
          description="Đăng ký quán đầu tiên để Admin phê duyệt và bắt đầu bán hàng."
          action={<Button onClick={openCreate}>Đăng ký quán ngay</Button>}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {restaurants.map((r) => {
            const media = resolveRestaurantMedia(r.imageUrl, r.name);
            return (
              <Card key={r.id} className="overflow-hidden flex flex-col">
                <div className="relative h-40" style={{ backgroundColor: media.fallbackBg }}>
                  <img
                    src={media.url}
                    alt={r.name}
                    onError={(e) => {
                      e.currentTarget.src = FALLBACK_FOOD_IMAGE;
                    }}
                    className="w-full h-full object-cover"
                  />
                  <div className="absolute top-3 left-3">
                    <RestaurantStatusBadge status={r.status} />
                  </div>
                </div>

                <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                  <div>
                    <h2 className="text-base font-bold text-gray-900">{r.name}</h2>
                    <p className="text-xs text-gray-500 mt-1 flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5 shrink-0" /> {r.address}
                    </p>
                    <a
                      href={buildGoogleMapsPlaceUrl({ lat: r.latitude, lng: r.longitude, address: r.address })}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[11px] font-semibold text-[#EE4D2D] hover:underline inline-flex items-center gap-1 mt-1"
                    >
                      Xem vị trí trên Google Maps <ExternalLink className="h-3 w-3" />
                    </a>
                    <div className="flex items-center gap-3 mt-2.5 text-xs text-gray-600">
                      <span>Ship: {formatVnd(r.deliveryFee)}</span>
                      <span>·</span>
                      <span>Min: {formatVnd(r.minOrder || 0)}</span>
                    </div>
                  </div>

                  <div className="space-y-3 pt-3 border-t border-gray-100">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-gray-700">Trạng thái nhận đơn</span>
                      <Switch
                        checked={r.isOpen}
                        disabled={toggleOpen.isPending}
                        onCheckedChange={(v) => toggleOpen.mutate({ id: r.id, isOpen: v })}
                        label={r.isOpen ? 'Mở cửa' : 'Tạm đóng'}
                      />
                    </div>

                    <div className="flex items-center gap-2">
                      <Link to={`/owner/restaurants/${r.id}/menu`} className="flex-1">
                        <Button size="sm" className="w-full">
                          <Utensils className="h-3.5 w-3.5" />
                          Quản lý thực đơn
                        </Button>
                      </Link>
                      <Button size="sm" variant="outline" onClick={() => openEdit(r)}>
                        <Edit2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Chỉnh sửa: ${editing.name}` : 'Đăng ký nhà hàng mới'}
        description={
          editing
            ? 'Cập nhật thông tin hiển thị của nhà hàng.'
            : 'Nhà hàng mới tạo sẽ có trạng thái Chờ duyệt cho đến khi Admin phê duyệt.'
        }
        size="lg"
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <Input
            label="Tên nhà hàng *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="VD: Bún Bò Huế O Xuân"
            required
          />
          <Textarea
            label="Mô tả"
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Giới thiệu ngắn về món đặc trưng..."
          />
          <GoogleMapAddressPicker
            title="Địa chỉ nhà hàng trên Google Maps"
            value={mapAddress}
            onChange={(next) => {
              setMapAddress(next);
              if (next) setForm((prev) => ({ ...prev, address: next.formattedAddress }));
            }}
            showLabel={false}
            showDetail={false}
            defaultLabel="Cửa hàng"
            heightClass="h-52"
            required
          />
          <Input
            label="Số điện thoại quán"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
            placeholder="02838000099"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <Input
              label="Loại ẩm thực (phân cách bởi dấu phẩy)"
              value={form.cuisinesText}
              onChange={(e) => setForm({ ...form, cuisinesText: e.target.value })}
              placeholder="Bún, Món Việt"
            />
            <Input
              label="URL hình ảnh (tuỳ chọn)"
              value={form.imageUrl}
              onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
              placeholder="https://..."
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Input
              label="Phí ship (VNĐ)"
              type="number"
              min={0}
              value={form.deliveryFee}
              onChange={(e) => setForm({ ...form, deliveryFee: e.target.value })}
            />
            <Input
              label="Đơn tối thiểu (VNĐ)"
              type="number"
              min={0}
              value={form.minOrder}
              onChange={(e) => setForm({ ...form, minOrder: e.target.value })}
            />
            <Input
              label="Thời gian (phút)"
              type="number"
              min={5}
              max={180}
              value={form.estimatedDeliveryMinutes}
              onChange={(e) => setForm({ ...form, estimatedDeliveryMinutes: e.target.value })}
            />
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-gray-100">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Huỷ
            </Button>
            <Button type="submit" loading={saveRestaurant.isPending}>
              {editing ? 'Lưu thay đổi' : 'Gửi đăng ký quán'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
