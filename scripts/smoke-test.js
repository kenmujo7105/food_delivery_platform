/**
 * Kiểm thử tích hợp nhanh toàn hệ thống thông qua API Gateway.
 * Chạy: node scripts/smoke-test.js  (yêu cầu Node 18+ và hệ thống đang chạy)
 */
const BASE = process.env.GATEWAY_URL || 'http://localhost:8080';

let passed = 0;
let failed = 0;

async function call(method, path, { token, body } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body && JSON.stringify(body),
  });
  const text = await res.text();
  let data;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function check(name, condition, info) {
  if (condition) {
    passed++;
    console.log(`  ✅ ${name}`);
  } else {
    failed++;
    console.log(`  ❌ ${name}`, info !== undefined ? JSON.stringify(info) : '');
  }
}

const login = async (email) => (await call('POST', '/api/auth/login', { body: { email, password: '123456' } })).data?.accessToken;

async function main() {
  console.log(`\n▶ Gateway: ${BASE}\n`);

  console.log('Hạ tầng');
  const health = await call('GET', '/health');
  check('Tất cả service UP', health.status === 200, health.data);

  console.log('\nAuth Service');
  const badLogin = await call('POST', '/api/auth/login', { body: { email: 'customer@food.local', password: 'wrong' } });
  check('Sai mật khẩu -> 401', badLogin.status === 401, badLogin);
  const customer = await login('customer@food.local');
  check('Đăng nhập khách hàng', !!customer);
  const me = await call('GET', '/api/users/me', { token: customer });
  check('GET /users/me', me.status === 200 && me.data.role === 'customer', me);
  check('Thiếu token -> 401', (await call('GET', '/api/users/me')).status === 401);
  check('Token giả -> 401', (await call('GET', '/api/users/me', { token: 'abc.def.ghi' })).status === 401);
  check('Khách gọi API admin -> 403', (await call('GET', '/api/users', { token: customer })).status === 403);
  const email = `test_${Date.now()}@food.local`;
  const reg = await call('POST', '/api/auth/register', { body: { email, password: '123456', fullName: 'Test User' } });
  check('Đăng ký tài khoản mới', reg.status === 201 && reg.data.user.role === 'customer', reg);
  const invalid = await call('POST', '/api/auth/register', { body: { email: 'not-an-email', password: '1' } });
  check('Dữ liệu sai -> 400 kèm chi tiết', invalid.status === 400 && invalid.data.error.details?.length > 0, invalid);

  console.log('\nRestaurant Service');
  const list = await call('GET', '/api/restaurants');
  check('Danh sách nhà hàng (public)', list.status === 200 && list.data.items.length > 0, list);
  const search = await call('GET', `/api/restaurants?search=${encodeURIComponent('phở')}`);
  check('Tìm kiếm "phở"', search.data.items?.some((r) => r.name.includes('Phở')), search.data);
  const restaurant = list.data.items[0];
  const menu = await call('GET', `/api/restaurants/${restaurant.id}/menu`);
  check('Xem thực đơn', menu.status === 200 && menu.data.length > 0, menu);

  const owner = await login('owner@food.local');
  const owner2 = await login('owner2@food.local');
  const admin = await login('admin@food.local');
  const mine = await call('GET', '/api/restaurants/mine', { token: owner });
  const OWNER_ID = '00000000-0000-4000-8000-000000000002';
  check('Chủ quán xem nhà hàng của mình', mine.status === 200 && mine.data.length >= 3 && mine.data.every((r) => r.ownerId === OWNER_ID), mine);

  const created = await call('POST', '/api/restaurants', {
    token: owner,
    body: { name: 'Bún Bò Test', address: '10 Trần Hưng Đạo, Q.5', cuisines: ['Bún'] },
  });
  check('Tạo nhà hàng -> pending', created.status === 201 && created.data.status === 'pending', created);
  const hidden = await call('GET', `/api/restaurants/${created.data.id}`);
  check('Nhà hàng pending bị ẩn với khách', hidden.status === 404, hidden);
  const approved = await call('PATCH', `/api/restaurants/${created.data.id}/status`, { token: admin, body: { status: 'approved' } });
  check('Admin duyệt nhà hàng', approved.data?.status === 'approved', approved);

  const item = await call('POST', `/api/restaurants/${created.data.id}/menu`, {
    token: owner,
    body: { name: 'Bún bò đặc biệt', price: 65000, category: 'Bún' },
  });
  check('Chủ quán thêm món', item.status === 201, item);
  const steal = await call('PUT', `/api/menu-items/${item.data.id}`, { token: owner2, body: { price: 1 } });
  check('Chủ quán khác sửa món -> 403', steal.status === 403, steal);
  check('Khách tạo nhà hàng -> 403', (await call('POST', '/api/restaurants', { token: customer, body: { name: 'X', address: 'xxxxx' } })).status === 403);
  check('Chủ quán xoá món', (await call('DELETE', `/api/menu-items/${item.data.id}`, { token: owner })).status === 204);
  // Dọn dữ liệu test: chuyển về rejected để không hiện ở trang chủ
  await call('PATCH', `/api/restaurants/${created.data.id}/status`, { token: admin, body: { status: 'rejected' } });

  console.log('\nBảo mật Gateway');
  // Kể cả khi đã đăng nhập, Gateway không có route nào trỏ tới /internal
  check('/internal không truy cập được từ ngoài', (await call('GET', `/api/internal/restaurants/${restaurant.id}`, { token: customer })).status === 404);
  const spoof = await fetch(`${BASE}/api/users/me`, { headers: { 'x-user-id': '00000000-0000-4000-8000-000000000001' } });
  check('Giả mạo header x-user-id -> 401', spoof.status === 401);

  console.log(`\nKết quả: ${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
