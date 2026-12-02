import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Edit2, Plus, Trash2, Utensils } from 'lucide-react';
import { toast } from 'sonner';
import { Button, Card, EmptyState, ErrorState, Input, Modal, Skeleton, Switch, Textarea } from '@/components/ui/primitives';
import { api } from '@/lib/api-client';
import { formatVnd } from '@/lib/format';
import type { MenuItem } from '@/types/api';

interface ItemFormState {
  name: string;
  price: string;
  category: string;
  description: string;
  imageUrl: string;
}

const EMPTY_ITEM: ItemFormState = {
  name: '',
  price: '45000',
  category: 'Món chính',
  description: '',
  imageUrl: '',
};

export function OwnerMenuPage() {
  const { id } = useParams<{ id: string }>();
  const qc = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MenuItem | null>(null);
  const [form, setForm] = useState<ItemFormState>(EMPTY_ITEM);
  const [deleting, setDeleting] = useState<MenuItem | null>(null);

  const { data: restaurant } = useQuery({
    queryKey: ['restaurant', id],
    queryFn: () => api.getRestaurant(id!),
    enabled: !!id,
  });

  const { data: menu = [], isLoading, isError, error, refetch } = useQuery({
    queryKey: ['restaurant-menu', id],
    queryFn: () => api.getRestaurantMenu(id!),
    enabled: !!id,
  });

  const saveItem = useMutation({
    mutationFn: () => {
      const payload = {
        name: form.name.trim(),
        price: Math.max(0, parseInt(form.price, 10) || 0),
        category: form.category.trim() || undefined,
        description: form.description.trim() || undefined,
        imageUrl: form.imageUrl.trim() || undefined,
      };
      return editing ? api.updateMenuItem(editing.id, payload) : api.addMenuItem(id!, payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurant-menu', id] });
      setModalOpen(false);
      toast.success(editing ? 'Đã cập nhật món ăn' : 'Đã thêm món mới vào thực đơn');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể lưu món ăn'),
  });

  const toggleAvail = useMutation({
    mutationFn: ({ itemId, isAvailable }: { itemId: string; isAvailable: boolean }) =>
      api.toggleMenuItemAvailability(itemId, isAvailable),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurant-menu', id] });
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể cập nhật trạng thái món'),
  });

  const removeItem = useMutation({
    mutationFn: (itemId: string) => api.deleteMenuItem(itemId),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['restaurant-menu', id] });
      setDeleting(null);
      toast.success('Đã xoá món khỏi thực đơn');
    },
    onError: (err: any) => toast.error(err?.message || 'Không thể xoá món'),
  });

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_ITEM);
    setModalOpen(true);
  }

  function openEdit(item: MenuItem) {
    setEditing(item);
    setForm({
      name: item.name,
      price: String(item.price),
      category: item.category || '',
      description: item.description || '',
      imageUrl: item.imageUrl || '',
    });
    setModalOpen(true);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error('Tên món không được để trống');
      return;
    }
    saveItem.mutate();
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <Link
            to="/owner/restaurants"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-gray-500 hover:text-[#EE4D2D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Quay lại danh sách quán
          </Link>
          <h1 className="text-2xl font-extrabold text-gray-900 mt-1">
            Thực đơn: {restaurant?.name || '...'}
          </h1>
        </div>
        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" />
          Thêm món mới
        </Button>
      </div>

      {isLoading ? (
        <Skeleton className="h-64 w-full" />
      ) : isError ? (
        <ErrorState message={(error as Error)?.message || 'Không thể tải thực đơn'} onRetry={refetch} />
      ) : menu.length === 0 ? (
        <EmptyState
          icon={<Utensils className="h-6 w-6" />}
          title="Thực đơn đang trống"
          description="Thêm món ăn đầu tiên để khách hàng có thể đặt món."
          action={<Button onClick={openCreate}>Thêm món ngay</Button>}
        />
      ) : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-gray-50 border-b border-gray-100 text-gray-500">
                <tr>
                  <th className="px-4 py-3 font-semibold">Tên món</th>
                  <th className="px-4 py-3 font-semibold">Danh mục</th>
                  <th className="px-4 py-3 font-semibold">Giá bán</th>
                  <th className="px-4 py-3 font-semibold">Tình trạng</th>
                  <th className="px-4 py-3 font-semibold text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {menu.map((item) => (
                  <tr key={item.id} className="hover:bg-gray-50/70">
                    <td className="px-4 py-3">
                      <p className="font-bold text-gray-900">{item.name}</p>
                      {item.description && <p className="text-[11px] text-gray-500 line-clamp-1">{item.description}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <span className="px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 font-medium">
                        {item.category || 'Khác'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-extrabold text-[#EE4D2D] tabular-nums">
                      {formatVnd(item.price)}
                    </td>
                    <td className="px-4 py-3">
                      <Switch
                        checked={item.isAvailable}
                        disabled={toggleAvail.isPending}
                        onCheckedChange={(v) => toggleAvail.mutate({ itemId: item.id, isAvailable: v })}
                        label={item.isAvailable ? 'Còn món' : 'Hết món'}
                      />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1">
                        <Button size="xs" variant="outline" onClick={() => openEdit(item)}>
                          <Edit2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="xs"
                          variant="outline"
                          className="text-red-600 hover:bg-red-50 hover:border-red-200"
                          onClick={() => setDeleting(item)}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {/* Add / Edit Item Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Sửa món: ${editing.name}` : 'Thêm món mới'}
      >
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <Input
            label="Tên món *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="VD: Phở bò đặc biệt"
            required
          />
          <div className="grid grid-cols-2 gap-3">
            <Input
              label="Giá bán (VNĐ) *"
              type="number"
              min={0}
              step={1000}
              value={form.price}
              onChange={(e) => setForm({ ...form, price: e.target.value })}
              required
            />
            <Input
              label="Danh mục"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              placeholder="VD: Món chính, Đồ uống"
            />
          </div>
          <Textarea
            label="Mô tả món"
            rows={2}
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <Input
            label="URL ảnh món (tuỳ chọn)"
            value={form.imageUrl}
            onChange={(e) => setForm({ ...form, imageUrl: e.target.value })}
            placeholder="https://..."
          />
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={() => setModalOpen(false)}>
              Huỷ
            </Button>
            <Button type="submit" loading={saveItem.isPending}>
              {editing ? 'Lưu thay đổi' : 'Thêm món'}
            </Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Xoá món ăn?"
        description={`Bạn chắc chắn muốn xoá "${deleting?.name}" khỏi thực đơn?`}
      >
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={() => setDeleting(null)}>
            Huỷ
          </Button>
          <Button
            variant="danger"
            loading={removeItem.isPending}
            onClick={() => deleting && removeItem.mutate(deleting.id)}
          >
            Xoá món
          </Button>
        </div>
      </Modal>
    </div>
  );
}
