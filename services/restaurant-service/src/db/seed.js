const { Restaurant, MenuItem } = require('../models');

// UUID cố định khớp với tài khoản demo trong Auth Service
const OWNER_1 = '00000000-0000-4000-8000-000000000002';
const OWNER_2 = '00000000-0000-4000-8000-000000000005';

const DATA = [
  {
    ownerId: OWNER_1,
    name: 'Phở Hà Nội Gia Truyền',
    description: 'Phở bò nấu theo công thức gia truyền, nước dùng hầm xương 12 tiếng.',
    address: '12 Nguyễn Trãi, Q.1, TP.HCM',
    latitude: 10.7712, longitude: 106.6929,
    phone: '02838000001',
    imageUrl: '/images/restaurants/pho.jpg',
    cuisines: ['Phở', 'Món Việt'],
    rating: 4.8, ratingCount: 1250, deliveryFee: 15000, estimatedDeliveryMinutes: 25,
    menu: [
      { name: 'Phở bò tái', price: 55000, category: 'Phở', description: 'Bò tái mềm, bánh phở tươi' },
      { name: 'Phở bò chín', price: 55000, category: 'Phở', description: 'Nạm, gầu chín thơm' },
      { name: 'Phở đặc biệt', price: 75000, category: 'Phở', description: 'Tái, nạm, gầu, gân, bò viên' },
      { name: 'Quẩy giòn', price: 10000, category: 'Món thêm' },
      { name: 'Trà đá', price: 5000, category: 'Đồ uống' },
    ],
  },
  {
    ownerId: OWNER_1,
    name: 'Cơm Tấm Sài Gòn',
    description: 'Cơm tấm sườn nướng than hoa chuẩn vị Sài Gòn.',
    address: '45 Võ Văn Tần, Q.3, TP.HCM',
    latitude: 10.7779, longitude: 106.6904,
    phone: '02838000002',
    imageUrl: '/images/restaurants/com-tam.jpg',
    cuisines: ['Cơm', 'Món Việt'],
    rating: 4.6, ratingCount: 890, deliveryFee: 12000, estimatedDeliveryMinutes: 20,
    menu: [
      { name: 'Cơm tấm sườn bì chả', price: 60000, category: 'Cơm tấm', description: 'Sườn nướng, bì, chả trứng' },
      { name: 'Cơm tấm sườn', price: 45000, category: 'Cơm tấm' },
      { name: 'Cơm tấm gà nướng', price: 50000, category: 'Cơm tấm' },
      { name: 'Canh chua cá lóc', price: 25000, category: 'Món thêm' },
      { name: 'Nước sâm', price: 15000, category: 'Đồ uống' },
    ],
  },
  {
    ownerId: OWNER_1,
    name: 'Bánh Mì Cô Ba',
    description: 'Bánh mì giòn rụm, nhân đầy đặn, pate nhà làm.',
    address: '88 Lê Lợi, Q.1, TP.HCM',
    latitude: 10.7734, longitude: 106.6996,
    phone: '02838000003',
    imageUrl: '/images/restaurants/banh-mi.jpg',
    cuisines: ['Bánh mì', 'Ăn vặt'],
    rating: 4.7, ratingCount: 2100, deliveryFee: 10000, estimatedDeliveryMinutes: 15,
    menu: [
      { name: 'Bánh mì thịt nướng', price: 30000, category: 'Bánh mì' },
      { name: 'Bánh mì đặc biệt', price: 40000, category: 'Bánh mì', description: 'Chả lụa, thịt nguội, pate, trứng' },
      { name: 'Bánh mì chả cá', price: 30000, category: 'Bánh mì' },
      { name: 'Cà phê sữa đá', price: 25000, category: 'Đồ uống' },
    ],
  },
  {
    ownerId: OWNER_2,
    name: 'Sushi Tokyo',
    description: 'Sushi & sashimi tươi mỗi ngày, đầu bếp Nhật Bản.',
    address: '21 Thảo Điền, TP.Thủ Đức, TP.HCM',
    latitude: 10.8024, longitude: 106.7347,
    phone: '02838000004',
    imageUrl: '/images/restaurants/sushi.jpg',
    cuisines: ['Nhật Bản', 'Sushi'],
    rating: 4.9, ratingCount: 640, deliveryFee: 25000, minOrder: 100000, estimatedDeliveryMinutes: 35,
    menu: [
      { name: 'Sushi cá hồi (6 miếng)', price: 120000, category: 'Sushi' },
      { name: 'Sashimi tổng hợp', price: 250000, category: 'Sashimi' },
      { name: 'California maki', price: 90000, category: 'Maki' },
      { name: 'Ramen tonkotsu', price: 110000, category: 'Ramen' },
      { name: 'Trà xanh Nhật', price: 20000, category: 'Đồ uống' },
    ],
  },
  {
    ownerId: OWNER_2,
    name: 'Pizza Napoli',
    description: 'Pizza đế mỏng nướng lò củi kiểu Ý.',
    address: '150 Hai Bà Trưng, Q.1, TP.HCM',
    latitude: 10.7819, longitude: 106.6995,
    phone: '02838000005',
    imageUrl: '/images/restaurants/pizza.jpg',
    cuisines: ['Pizza', 'Món Âu'],
    rating: 4.5, ratingCount: 720, deliveryFee: 20000, estimatedDeliveryMinutes: 30,
    menu: [
      { name: 'Pizza Margherita', price: 150000, category: 'Pizza' },
      { name: 'Pizza hải sản', price: 190000, category: 'Pizza' },
      { name: 'Mỳ Ý bò bằm', price: 120000, category: 'Mỳ Ý' },
      { name: 'Coca-Cola', price: 20000, category: 'Đồ uống' },
    ],
  },
  {
    ownerId: OWNER_2,
    name: 'Trà Sữa Mây',
    description: 'Trà sữa trân châu nấu mới mỗi giờ, topping phong phú.',
    address: '9 Sư Vạn Hạnh, Q.10, TP.HCM',
    latitude: 10.7704, longitude: 106.6708,
    phone: '02838000006',
    imageUrl: '/images/restaurants/tra-sua.jpg',
    cuisines: ['Trà sữa', 'Đồ uống'],
    rating: 4.4, ratingCount: 1530, deliveryFee: 10000, estimatedDeliveryMinutes: 20,
    menu: [
      { name: 'Trà sữa trân châu đường đen', price: 45000, category: 'Trà sữa' },
      { name: 'Trà đào cam sả', price: 40000, category: 'Trà trái cây' },
      { name: 'Matcha latte', price: 50000, category: 'Trà sữa' },
      { name: 'Topping thạch phô mai', price: 10000, category: 'Topping' },
    ],
  },
];

async function seed() {
  if ((await Restaurant.estimatedDocumentCount()) > 0) {
    // Backfill toạ độ cho các nhà hàng mẫu đã seed trước đây
    for (const info of DATA) {
      await Restaurant.updateOne(
        { name: info.name, latitude: null },
        { $set: { latitude: info.latitude, longitude: info.longitude } },
      );
    }
    return;
  }
  for (const { menu, ...info } of DATA) {
    const restaurant = await Restaurant.create({ ...info, status: 'approved' });
    await MenuItem.insertMany(menu.map((m) => ({ ...m, restaurantId: restaurant._id })));
  }
  console.log(`[db] seeded ${DATA.length} restaurants`);
}

module.exports = { seed };
