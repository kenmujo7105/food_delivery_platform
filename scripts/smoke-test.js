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

/** Saga chạy bất đồng bộ -> poll cho tới khi điều kiện thoả hoặc hết thời gian */
async function waitFor(fetcher, predicate, timeoutMs = 15000) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeoutMs) {
    last = await fetcher();
    if (predicate(last)) return last;
    await new Promise((r) => setTimeout(r, 300));
  }
  return last;
}

async function sagaTests({ owner, owner2, customer, admin }) {
  console.log('\nOrder + Payment Saga');

  // Khách hàng mới -> ví 0đ, nạp 300.000đ để kết quả kiểm thử luôn xác định
  const email = `saga_${Date.now()}@food.local`;
  const phone = `037${String(Date.now()).slice(-7)}`;
  const defaultTestAddress = {
    label: 'Nhà riêng',
    formattedAddress: '268 Lý Thường Kiệt, Phường 14, Quận 10, TP. Hồ Chí Minh',
    latitude: 10.7721,
    longitude: 106.6579,
  };
  const otpRes = await call('POST', '/api/auth/register/send-otp', {
    body: { email, password: '123456', fullName: 'Saga Tester', phone, address: defaultTestAddress },
  });
  const buyer = (
    await call('POST', '/api/auth/register', {
      body: { email, password: '123456', fullName: 'Saga Tester', phone, address: defaultTestAddress, otp: otpRes.data?.devOtp },
    })
  ).data.accessToken;
  const balance = async () => (await call('GET', '/api/wallets/me', { token: buyer })).data.balance;
  const topUp = await call('POST', '/api/wallets/me/top-up', { token: buyer, body: { amount: 300000 } });
  check('Nạp ví 300.000đ', topUp.data?.balance === 300000, topUp);

  const pho = (await call('GET', `/api/restaurants?search=${encodeURIComponent('Phở Hà Nội')}`)).data.items[0];
  const menu = (await call('GET', `/api/restaurants/${pho.id}/menu`)).data;
  const dacBiet = menu.find((m) => m.name === 'Phở đặc biệt'); // 75.000đ, phí ship 15.000đ
  const getOrder = (id, token = buyer) => async () => (await call('GET', `/api/orders/${id}`, { token })).data;
  const placeOrder = (quantity, paymentMethod) =>
    call('POST', '/api/orders', {
      token: buyer,
      body: {
        restaurantId: pho.id,
        items: [{ menuItemId: dacBiet.id, quantity }],
        deliveryAddress: '268 Lý Thường Kiệt, Q.10, TP.HCM',
        phone: '0901234567',
        paymentMethod,
      },
    });

  // 1. Thanh toán ví thành công
  const o1 = await placeOrder(2, 'wallet');
  check('Tạo đơn -> pending_payment, giá lấy từ server', o1.status === 201 && o1.data.status === 'pending_payment' && o1.data.total === 165000, o1);
  const o1Placed = await waitFor(getOrder(o1.data.id), (o) => o.status === 'placed');
  check('payment.succeeded -> đơn chuyển placed, đã thanh toán', o1Placed.status === 'placed' && o1Placed.payment.status === 'paid', o1Placed);
  check('Ví bị trừ 165.000đ', (await balance()) === 135000);

  // 2. Thiếu tiền -> Saga tự huỷ đơn
  const o2 = await placeOrder(2, 'wallet');
  const o2Done = await waitFor(getOrder(o2.data.id), (o) => o.status === 'cancelled');
  check('payment.failed -> đơn tự huỷ (bù trừ)', o2Done.status === 'cancelled' && o2Done.payment.status === 'failed', o2Done);
  check('Ví không bị trừ khi thất bại', (await balance()) === 135000);

  // 3. COD
  const o3 = await placeOrder(1, 'cod');
  const o3Placed = await waitFor(getOrder(o3.data.id), (o) => o.status === 'placed');
  check('Đơn COD -> placed', o3Placed.status === 'placed' && o3Placed.payment.status === 'cod', o3Placed);

  // 4. Chủ quán xử lý đơn theo máy trạng thái
  const setStatus = (id, status, token = owner) => call('PATCH', `/api/orders/${id}/status`, { token, body: { status } });
  check('Chủ quán khác cập nhật đơn -> 403', (await setStatus(o1.data.id, 'confirmed', owner2)).status === 403);
  check('Khách gọi API của chủ quán -> 403', (await setStatus(o1.data.id, 'confirmed', buyer)).status === 403);
  check('Bỏ qua bước (placed -> ready_for_pickup) -> 409', (await setStatus(o1.data.id, 'ready_for_pickup')).status === 409);
  const confirmed = await setStatus(o1.data.id, 'confirmed');
  const preparing = await setStatus(o1.data.id, 'preparing');
  const ready = await setStatus(o1.data.id, 'ready_for_pickup');
  check('confirmed -> preparing -> ready_for_pickup', confirmed.status === 200 && preparing.status === 200 && ready.data?.status === 'ready_for_pickup', ready);
  check('Khách huỷ khi quán đã làm xong -> 409', (await call('POST', `/api/orders/${o1.data.id}/cancel`, { token: buyer })).status === 409);
  check('Lịch sử trạng thái đầy đủ', ready.data?.history?.length >= 5, ready.data?.history);

  // 5. Khách huỷ đơn đã thanh toán -> Payment hoàn tiền
  const o4 = await placeOrder(1, 'wallet');
  await waitFor(getOrder(o4.data.id), (o) => o.status === 'placed');
  check('Ví bị trừ 90.000đ', (await balance()) === 45000);
  const cancel = await call('POST', `/api/orders/${o4.data.id}/cancel`, { token: buyer, body: { reason: 'Đặt nhầm' } });
  check('Khách huỷ -> cancelled, chờ hoàn tiền', cancel.data?.status === 'cancelled' && cancel.data.payment.status === 'refund_pending', cancel);
  const o4Refunded = await waitFor(getOrder(o4.data.id), (o) => o.payment.status === 'refunded');
  check('payment.refunded -> đơn ghi nhận đã hoàn tiền', o4Refunded.payment.status === 'refunded', o4Refunded);
  check('Ví được hoàn lại 90.000đ', (await balance()) === 135000);

  // 6. Chủ quán từ chối đơn COD
  const reject = await setStatus(o3.data.id, 'cancelled');
  check('Chủ quán từ chối đơn COD', reject.data?.status === 'cancelled', reject);

  // 7. Các trường hợp khác
  const bad = await call('POST', '/api/orders', {
    token: buyer,
    body: { restaurantId: pho.id, items: [{ menuItemId: '000000000000000000000000', quantity: 1 }], deliveryAddress: 'abcde', phone: '0901234567', paymentMethod: 'cod' },
  });
  check('Món không tồn tại -> 400', bad.status === 400, bad);
  check('Khách khác xem đơn -> 404', (await call('GET', `/api/orders/${o1.data.id}`, { token: customer })).status === 404);
  const mine = await call('GET', '/api/orders/me', { token: buyer });
  check('Danh sách đơn của tôi', mine.data?.total === 4, mine.data?.total);
  const ownerOrders = await call('GET', '/api/orders/restaurant?status=ready_for_pickup', { token: owner });
  check('Chủ quán xem đơn của quán mình', ownerOrders.data?.items.some((o) => o.id === o1.data.id), ownerOrders.data?.total);
  const payment = await call('GET', `/api/payments/order/${o1.data.id}`, { token: buyer });
  check('Tra cứu giao dịch của đơn', payment.data?.status === 'succeeded' && payment.data.amount === 165000, payment);

  // 8. Delivery Service and Notification Service
  // 8. Delivery Service and Notification Service
  console.log('\nDelivery & Notification Service');
  // Chờ delivery được tạo bất đồng bộ (Saga)
  const getDeliveries = () => call('GET', '/api/deliveries', { token: admin });
  const dList = await waitFor(getDeliveries, (res) => Array.isArray(res.data) && res.data.some(d => d.order_id === o1.data.id));
  const delivery = Array.isArray(dList?.data) ? dList.data.find(d => d.order_id === o1.data.id) : null;
  check('Delivery được tạo khi đơn hàng confirmed', !!delivery, delivery);

  if (delivery) {
    const updated = await call('PATCH', `/api/deliveries/${delivery.id}/status`, { token: admin, body: { status: 'picking_up' } });
    check('Cập nhật trạng thái giao hàng', updated.status === 200 && updated.data.status === 'picking_up', updated);
  }

  const notifs = await call('GET', '/api/notifications', { token: admin });
  check('Notification bắt được các sự kiện', notifs.status === 200 && notifs.data?.length > 0, notifs.data?.length);
}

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
  const phone = `038${String(Date.now()).slice(-7)}`;
  const testMapAddress = {
    label: 'Nhà riêng',
    formattedAddress: '123 Lê Lợi, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh',
    latitude: 10.7731,
    longitude: 106.6983,
  };
  const fakePhoneRes = await call('POST', '/api/auth/register/send-otp', {
    body: { email, password: '123456', fullName: 'Test User', phone: '0123456789', address: testMapAddress },
  });
  check('Chặn SĐT không hợp lệ -> 400', fakePhoneRes.status === 400, fakePhoneRes);
  const missingAddrRes = await call('POST', '/api/auth/register/send-otp', {
    body: { email, password: '123456', fullName: 'Test User', phone },
  });
  check('Chặn đăng ký thiếu địa chỉ Google Maps -> 400', missingAddrRes.status === 400, missingAddrRes);
  const sendOtp = await call('POST', '/api/auth/register/send-otp', {
    body: { email, password: '123456', fullName: 'Test User', phone, address: testMapAddress },
  });
  check('Gửi OTP đăng ký -> 200', sendOtp.status === 200 && !!sendOtp.data?.devOtp, sendOtp);
  const reg = await call('POST', '/api/auth/register', {
    body: { email, password: '123456', fullName: 'Test User', phone, address: testMapAddress, otp: sendOtp.data?.devOtp },
  });
  check('Xác nhận OTP & đăng ký tài khoản mới', reg.status === 201 && reg.data.user.role === 'customer' && reg.data.user.addresses?.length === 1, reg);

  // Kiểm thử sổ địa chỉ Google Maps (tối thiểu 1 địa chỉ)
  const customerAddrs = await call('GET', '/api/users/me/addresses', { token: customer });
  check('GET /users/me/addresses trả về >= 1 địa chỉ', customerAddrs.status === 200 && customerAddrs.data.length >= 1, customerAddrs);
  const addedAddr = await call('POST', '/api/users/me/addresses', {
    token: customer,
    body: {
      label: 'Công ty',
      formattedAddress: '45 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
      latitude: 10.7745,
      longitude: 106.7037,
    },
  });
  check('Thêm địa chỉ thứ 2 -> 201', addedAddr.status === 201 && !!addedAddr.data?.id, addedAddr);
  if (addedAddr.data?.id) {
    const delRes = await call('DELETE', `/api/users/me/addresses/${addedAddr.data.id}`, { token: customer });
    check('Xoá địa chỉ thứ 2 -> 200', delRes.status === 200, delRes);
  }
  if (customerAddrs.data?.length === 1) {
    const delLast = await call('DELETE', `/api/users/me/addresses/${customerAddrs.data[0].id}`, { token: customer });
    check('Chặn xoá địa chỉ cuối cùng -> 400', delLast.status === 400, delLast);
  }
  const forgotRes = await call('POST', '/api/auth/forgot-password', { body: { email } });
  check('Quên mật khẩu gửi OTP -> 200', forgotRes.status === 200 && !!forgotRes.data?.devOtp, forgotRes);
  const resetRes = await call('POST', '/api/auth/reset-password', {
    body: { email, otp: forgotRes.data?.devOtp, newPassword: 'newpassword123' },
  });
  check('Đặt lại mật khẩu bằng OTP -> 200', resetRes.status === 200, resetRes);
  const relogin = await call('POST', '/api/auth/login', { body: { email, password: 'newpassword123' } });
  check('Đăng nhập bằng mật khẩu mới -> 200', relogin.status === 200 && !!relogin.data?.accessToken, relogin);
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

  await sagaTests({ owner, owner2, customer, admin });

  console.log(`\nKết quả: ${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
