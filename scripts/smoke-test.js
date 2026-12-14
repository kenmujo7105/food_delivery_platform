/**
 * Kiểm thử tích hợp nhanh toàn hệ thống thông qua API Gateway.
 * Chạy: node scripts/smoke-test.js  (yêu cầu Node 18+ và hệ thống đang chạy)
 */
const { execSync } = require('child_process');
const BASE = process.env.GATEWAY_URL || 'http://localhost:8080';

function resolveOtp(email, res) {
  if (res?.data?.devOtp) return res.data.devOtp;
  try {
    const logs = execSync('docker compose logs --tail=120 auth-service', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const escaped = email.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const matches = [...logs.matchAll(new RegExp(`to=${escaped}\\s+code=(\\d{6})`, 'g'))];
    return matches.length > 0 ? matches[matches.length - 1][1] : null;
  } catch {
    return null;
  }
}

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
  const buyerOtp = resolveOtp(email, otpRes);
  const buyer = (
    await call('POST', '/api/auth/register', {
      body: { email, password: '123456', fullName: 'Saga Tester', phone, address: defaultTestAddress, otp: buyerOtp },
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
        deliveryLat: 10.7721,
        deliveryLng: 106.6579,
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

  // 8. Delivery Service, Live Shipper Tracking & Notification Service
  console.log('\nDelivery, Tracking & Notification Service');
  const shipper = await login('shipper@food.local');
  check('Đăng nhập shipper', !!shipper);

  const trackCfg = await call('GET', '/api/deliveries/config', { token: buyer });
  check(
    'GET /api/deliveries/config trả về cấu hình tracking',
    trackCfg.status === 200 && typeof trackCfg.data?.demoMode === 'boolean' && trackCfg.data?.geofenceMeters > 0,
    trackCfg,
  );

  // Chờ delivery được tạo và đồng bộ ready_for_pickup (Saga)
  const getDeliveries = () => call('GET', '/api/deliveries', { token: shipper });
  const dList = await waitFor(
    getDeliveries,
    (res) => Array.isArray(res.data) && res.data.some((d) => d.order_id === o1.data.id && d.order_status === 'ready_for_pickup'),
  );
  const delivery = Array.isArray(dList?.data) ? dList.data.find((d) => d.order_id === o1.data.id) : null;
  check('Delivery được tạo và đồng bộ ready_for_pickup', !!delivery, delivery);

  if (delivery && shipper) {
    const badJump = await call('PATCH', `/api/deliveries/${delivery.id}/status`, {
      token: shipper,
      body: { status: 'delivered' },
    });
    check('Chặn nhảy cóc pending -> delivered -> 409', badJump.status === 409, badJump);

    const picked = await call('PATCH', `/api/deliveries/${delivery.id}/status`, {
      token: shipper,
      body: { status: 'picking_up' },
    });
    check('Shipper nhận đơn (picking_up)', picked.status === 200 && picked.data.status === 'picking_up', picked);

    const delivering = await call('PATCH', `/api/deliveries/${delivery.id}/status`, {
      token: shipper,
      body: { status: 'delivering' },
    });
    check('Shipper bắt đầu giao (delivering)', delivering.status === 200 && delivering.data.status === 'delivering', delivering);

    // Lấy tuyến đường OSRM (hoặc fallback) Quán -> Khách
    const routeRes = await call('GET', `/api/deliveries/${delivery.id}/route`, { token: shipper });
    check(
      'GET /api/deliveries/:id/route trả về polyline >= 2 điểm',
      routeRes.status === 200 && Array.isArray(routeRes.data?.coordinates) && routeRes.data.coordinates.length >= 2,
      routeRes.status === 200 ? { points: routeRes.data?.coordinates?.length, provider: routeRes.data?.provider } : routeRes,
    );

    // Kiểm tra bảo mật & validation
    const custPostLoc = await call('POST', `/api/deliveries/${delivery.id}/location`, {
      token: buyer,
      body: { lat: 10.772, lng: 106.68, source: 'gps' },
    });
    check('Khách không thể POST vị trí shipper -> 403', custPostLoc.status === 403, custPostLoc);

    const badCoord = await call('POST', `/api/deliveries/${delivery.id}/location`, {
      token: shipper,
      body: { lat: 999, lng: 106.68, source: 'gps' },
    });
    check('Tọa độ không hợp lệ -> 400', badCoord.status === 400, badCoord);

    const otherCustTrack = await call('GET', `/api/deliveries/track/${o1.data.id}`, { token: customer });
    check('Khách hàng khác không xem được tracking đơn này -> 403', otherCustTrack.status === 403, otherCustTrack);

    // Shipper gửi vị trí giữa đường & cuối đường
    const coords = routeRes.data?.coordinates || [[10.7712, 106.6929], [10.7721, 106.6579]];
    const midPt = coords[Math.floor(coords.length / 2)];
    const endPt = coords[coords.length - 1];

    const midPost = await call('POST', `/api/deliveries/${delivery.id}/location`, {
      token: shipper,
      body: { lat: midPt[0], lng: midPt[1], source: trackCfg.data?.demoMode ? 'simulated' : 'gps' },
    });
    check(
      'Shipper gửi vị trí dọc lộ trình -> 200 kèm ETA & progress',
      midPost.status === 200 && typeof midPost.data?.progress === 'number',
      midPost,
    );

    const buyerTrack = await call('GET', `/api/deliveries/track/${o1.data.id}`, { token: buyer });
    check(
      'Khách chủ đơn theo dõi vị trí shipper -> 200 kèm polyline & tọa độ shipper',
      buyerTrack.status === 200 &&
        buyerTrack.data?.shipper?.lat === midPt[0] &&
        Array.isArray(buyerTrack.data?.route?.coordinates),
      buyerTrack.status === 200 ? { status: buyerTrack.data?.status, shipper: buyerTrack.data?.shipper } : buyerTrack,
    );

    // Gửi điểm cuối -> vào vùng geofence -> Giao thành công
    const endPost = await call('POST', `/api/deliveries/${delivery.id}/location`, {
      token: shipper,
      body: { lat: endPt[0], lng: endPt[1], source: trackCfg.data?.demoMode ? 'simulated' : 'gps' },
    });
    check(
      'Shipper tới tọa độ đích -> withinGeofence = true',
      endPost.status === 200 && endPost.data?.withinGeofence === true,
      endPost,
    );

    const completed = await call('PATCH', `/api/deliveries/${delivery.id}/status`, {
      token: shipper,
      body: { status: 'delivered' },
    });
    check('Shipper hoàn tất giao hàng (delivered)', completed.status === 200 && completed.data?.status === 'delivered', completed);

    const o1Delivered = await waitFor(getOrder(o1.data.id), (o) => o.status === 'delivered');
    check('Saga đồng bộ đơn hàng -> delivered', o1Delivered.status === 'delivered', o1Delivered?.status);

    const reopenDelivered = await call('PATCH', `/api/deliveries/${delivery.id}/status`, {
      token: shipper,
      body: { status: 'picking_up' },
    });
    check('Chặn mở lại đơn đã giao (delivered -> picking_up) -> 409', reopenDelivered.status === 409, reopenDelivered);
  }

  // 9. Kiểm tra chặn lấy hàng sớm (trước ready_for_pickup) & delivery.failed hoàn tiền ví
  const o5 = await placeOrder(1, 'wallet');
  await waitFor(getOrder(o5.data.id), (o) => o.status === 'placed');
  await setStatus(o5.data.id, 'confirmed');
  const d5List = await waitFor(
    getDeliveries,
    (res) => Array.isArray(res.data) && res.data.some((d) => d.order_id === o5.data.id),
  );
  const d5 = Array.isArray(d5List?.data) ? d5List.data.find((d) => d.order_id === o5.data.id) : null;
  if (d5 && shipper) {
    await call('PATCH', `/api/deliveries/${d5.id}/status`, { token: shipper, body: { status: 'picking_up' } });
    const earlyDeliver = await call('PATCH', `/api/deliveries/${d5.id}/status`, { token: shipper, body: { status: 'delivering' } });
    check('Chặn shipper chuyển delivering khi quán chưa ready_for_pickup -> 409', earlyDeliver.status === 409, earlyDeliver);

    await setStatus(o5.data.id, 'preparing');
    await setStatus(o5.data.id, 'ready_for_pickup');
    await waitFor(
      getDeliveries,
      (res) => Array.isArray(res.data) && res.data.some((d) => d.id === d5.id && d.order_status === 'ready_for_pickup'),
    );
    await call('PATCH', `/api/deliveries/${d5.id}/status`, { token: shipper, body: { status: 'delivering' } });
    await waitFor(getOrder(o5.data.id), (o) => o.status === 'delivering');
    await call('PATCH', `/api/deliveries/${d5.id}/status`, {
      token: shipper,
      body: { status: 'failed', reason: 'Không liên lạc được khách' },
    });
    const o5Failed = await waitFor(getOrder(o5.data.id), (o) => o.status === 'cancelled' && o.payment.status === 'refunded');
    check(
      'delivery.failed -> Order huỷ & Payment hoàn tiền ví',
      o5Failed.status === 'cancelled' && o5Failed.payment.status === 'refunded' && (await balance()) === 135000,
      { status: o5Failed.status, payment: o5Failed.payment.status, balance: await balance() },
    );
  }

  const notifs = await waitFor(
    () => call('GET', '/api/notifications', { token: admin }),
    (res) =>
      Array.isArray(res.data) &&
      res.data.some((n) => n.type.startsWith('payment.')) &&
      res.data.some((n) => n.type.startsWith('delivery.')),
  );
  check(
    'Notification bắt đủ sự kiện order.*, payment.*, delivery.*',
    notifs.status === 200 &&
      notifs.data.some((n) => n.type.startsWith('order.')) &&
      notifs.data.some((n) => n.type.startsWith('payment.')) &&
      notifs.data.some((n) => n.type.startsWith('delivery.')),
    { total: notifs.data?.length, types: [...new Set((notifs.data || []).map((n) => n.type))] },
  );
}

async function multiRoleTests({ admin }) {
  console.log('\nMulti-Role Account (1 Account — N Role Profiles)');

  const ts = Date.now();
  const baseAddr = {
    label: 'Nhà riêng',
    formattedAddress: '190 Pasteur, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh',
    latitude: 10.7824,
    longitude: 106.6921,
  };

  // 1. Chặn đăng ký đồng thời restaurant_owner + shipper
  const badPair = await call('POST', '/api/auth/register/send-otp', {
    body: {
      email: `badpair_${ts}@food.local`,
      password: '123456',
      fullName: 'Bad Pair',
      phone: `035${String(ts).slice(-7)}`,
      address: baseAddr,
      roles: ['restaurant_owner', 'shipper'],
    },
  });
  check('Chặn đăng ký đồng thời Chủ quán + Shipper -> 400', badPair.status === 400, badPair);

  // 2. Chặn đăng ký 3 vai trò cùng lúc
  const badThree = await call('POST', '/api/auth/register/send-otp', {
    body: {
      email: `badthree_${ts}@food.local`,
      password: '123456',
      fullName: 'Bad Three',
      phone: `036${String(ts).slice(-7)}`,
      address: baseAddr,
      roles: ['customer', 'restaurant_owner', 'shipper'],
    },
  });
  check('Chặn đăng ký 3 vai trò cùng lúc -> 400', badThree.status === 400, badThree);

  // 3. Đăng ký 1 email mới với 2 vai trò hợp lệ (customer + restaurant_owner)
  const dualEmail = `dual_oc_${ts}@food.local`;
  const dualPhone = `039${String(ts).slice(-7)}`;
  const otpDual = await call('POST', '/api/auth/register/send-otp', {
    body: {
      email: dualEmail,
      password: '123456',
      fullName: 'Dual Owner Customer',
      phone: dualPhone,
      address: baseAddr,
      roles: ['customer', 'restaurant_owner'],
    },
  });
  const dualOtpCode = resolveOtp(dualEmail, otpDual);
  check('Gửi OTP đăng ký 2 vai trò (Khách + Chủ quán) -> 200', otpDual.status === 200 && !!dualOtpCode, otpDual);
  const regDual = await call('POST', '/api/auth/register', {
    body: {
      email: dualEmail,
      password: '123456',
      fullName: 'Dual Owner Customer',
      phone: dualPhone,
      address: baseAddr,
      roles: ['customer', 'restaurant_owner'],
      otp: dualOtpCode,
    },
  });
  check(
    'Tạo đúng 1 Account + 2 Role Profiles (Khách + Chủ quán)',
    regDual.status === 201 &&
      regDual.data.user.roles?.length === 2 &&
      regDual.data.user.roleProfiles?.length === 2 &&
      regDual.data.user.availableRolesToAdd?.length === 0,
    regDual,
  );

  // 4. Chặn gắn thêm shipper vào tài khoản đã có restaurant_owner
  const dualTokenCustomer = regDual.data?.accessToken;
  const dualAccountId = regDual.data?.user?.id;
  if (!dualTokenCustomer || !dualAccountId) return;
  const addConflictingShipper = await call('POST', '/api/users/me/roles', {
    token: dualTokenCustomer,
    body: { role: 'shipper' },
  });
  check('Chặn thêm Shipper vào tài khoản đã có Chủ quán -> 409', addConflictingShipper.status === 409, addConflictingShipper);

  // 5. Login đa vai trò với selectRolePrompt -> chọn restaurant_owner
  const promptLogin = await call('POST', '/api/auth/login', {
    body: { email: dualEmail, password: '123456', selectRolePrompt: true },
  });
  check(
    'Login tài khoản 2 vai trò trả requiresRoleSelection + roleSelectionToken',
    promptLogin.status === 200 &&
      promptLogin.data.requiresRoleSelection === true &&
      !!promptLogin.data.roleSelectionToken,
    promptLogin,
  );
  const selectedOwner = await call('POST', '/api/auth/select-role', {
    body: { roleSelectionToken: promptLogin.data.roleSelectionToken, role: 'restaurant_owner' },
  });
  check(
    'POST /auth/select-role cấp JWT với activeRole = restaurant_owner & cùng Account ID',
    selectedOwner.status === 200 &&
      selectedOwner.data.user.role === 'restaurant_owner' &&
      selectedOwner.data.user.id === dualAccountId,
    selectedOwner,
  );

  // 6. Kiểm tra tách biệt quyền theo Active Role khi switch-role
  const ownerWalletBlocked = await call('GET', '/api/wallets/me', { token: selectedOwner.data.accessToken });
  check('Khi activeRole = restaurant_owner bị chặn gọi Ví khách -> 403', ownerWalletBlocked.status === 403, ownerWalletBlocked);

  const switchedToCustomer = await call('POST', '/api/auth/switch-role', {
    token: selectedOwner.data.accessToken,
    body: { role: 'customer' },
  });
  check(
    'POST /auth/switch-role chuyển về customer thành công',
    switchedToCustomer.status === 200 &&
      switchedToCustomer.data.user.role === 'customer' &&
      switchedToCustomer.data.user.id === dualAccountId,
    switchedToCustomer,
  );
  const customerWalletOk = await call('GET', '/api/wallets/me', { token: switchedToCustomer.data.accessToken });
  check('Sau khi chuyển sang customer gọi Ví khách -> 200', customerWalletOk.status === 200, customerWalletOk);

  // 7. Đăng ký 1 vai trò (shipper) -> chặn thêm Chủ quán -> thêm Khách qua /register/add-role (cùng email)
  const shipEmail = `ship_add_${ts}@food.local`;
  const shipPhone = `034${String(ts).slice(-7)}`;
  const shipOtp = await call('POST', '/api/auth/register/send-otp', {
    body: { email: shipEmail, password: '123456', fullName: 'Shipper Solo', phone: shipPhone, address: baseAddr, role: 'shipper' },
  });
  const shipOtpCode = resolveOtp(shipEmail, shipOtp);
  const shipReg = await call('POST', '/api/auth/register', {
    body: { email: shipEmail, password: '123456', fullName: 'Shipper Solo', phone: shipPhone, address: baseAddr, role: 'shipper', otp: shipOtpCode },
  });
  const shipAccountId = shipReg.data?.user?.id;
  check('Đăng ký tài khoản Shipper đơn lẻ -> 201', shipReg.status === 201 && shipReg.data.user.role === 'shipper', shipReg);

  const shipAddOwner = await call('POST', '/api/users/me/roles', {
    token: shipReg.data.accessToken,
    body: { role: 'restaurant_owner' },
  });
  check('Chặn thêm Chủ quán vào tài khoản đã có Shipper -> 409', shipAddOwner.status === 409, shipAddOwner);

  // Chống Account Takeover khi dùng email đã có để đăng ký thêm vai trò với sai mật khẩu
  const wrongPwAddOtp = await call('POST', '/api/auth/register/send-otp', {
    body: { email: shipEmail, password: 'wrongpassword', fullName: 'Attacker', phone: shipPhone, address: baseAddr, role: 'customer' },
  });
  check('Chặn thêm role vào email đã có khi sai mật khẩu gốc -> 401', wrongPwAddOtp.status === 401, wrongPwAddOtp);

  const validAddOtp = await call('POST', '/api/auth/register/send-otp', {
    body: { email: shipEmail, password: '123456', fullName: 'Shipper Solo', phone: shipPhone, address: baseAddr, role: 'customer' },
  });
  const addRoleOtpCode = resolveOtp(shipEmail, validAddOtp);
  check(
    'Gửi OTP add_role cho email đã tồn tại (đúng mật khẩu) -> 200 mode=add_role',
    validAddOtp.status === 200 && validAddOtp.data.mode === 'add_role' && !!addRoleOtpCode,
    validAddOtp,
  );
  const addedCustomer = await call('POST', '/api/auth/register/add-role', {
    body: { email: shipEmail, password: '123456', role: 'customer', otp: addRoleOtpCode },
  });
  check(
    'POST /auth/register/add-role gắn thêm customer vào ĐÚNG Account ID cũ',
    addedCustomer.status === 201 &&
      addedCustomer.data.user.id === shipAccountId &&
      addedCustomer.data.user.role === 'customer' &&
      addedCustomer.data.user.roles?.length === 2,
    addedCustomer,
  );

  // 8. Admin khoá riêng 1 Role Profile (restaurant_owner) nhưng giữ nguyên customer
  const suspendOwnerRole = await call('PATCH', `/api/users/${dualAccountId}/roles/restaurant_owner/status`, {
    token: admin,
    body: { status: 'suspended' },
  });
  check('Admin khoá riêng role restaurant_owner -> 200', suspendOwnerRole.status === 200, suspendOwnerRole);
  const switchToSuspended = await call('POST', '/api/auth/switch-role', {
    token: switchedToCustomer.data.accessToken,
    body: { role: 'restaurant_owner' },
  });
  check('Switch sang role bị khoá -> 403', switchToSuspended.status === 403, switchToSuspended);
  const customerStillAlive = await call('GET', '/api/users/me', { token: switchedToCustomer.data.accessToken });
  check('Role customer còn lại trên cùng Account vẫn hoạt động -> 200', customerStillAlive.status === 200, customerStillAlive);

  // Khoá toàn bộ Account gốc -> mọi đăng nhập bị chặn
  const lockAccount = await call('PATCH', `/api/users/${dualAccountId}/status`, {
    token: admin,
    body: { isActive: false },
  });
  check('Admin khoá toàn bộ Account gốc -> 200', lockAccount.status === 200, lockAccount);
  const loginLocked = await call('POST', '/api/auth/login', {
    body: { email: dualEmail, password: '123456' },
  });
  check('Đăng nhập vào Account bị khoá -> 403', loginLocked.status === 403, loginLocked);

  // 9. Kiểm tra 2 tài khoản demo 2 vai trò đã seed sẵn
  const demoOC = await call('POST', '/api/auth/login', {
    body: { email: 'owner-customer@food.local', password: '123456', selectRolePrompt: true },
  });
  check(
    'Demo owner-customer@food.local có 2 vai trò (Khách + Chủ quán)',
    demoOC.status === 200 && demoOC.data.requiresRoleSelection === true && demoOC.data.roles?.length === 2,
    demoOC,
  );
  const demoSC = await call('POST', '/api/auth/login', {
    body: { email: 'shipper-customer@food.local', password: '123456', selectRolePrompt: true },
  });
  check(
    'Demo shipper-customer@food.local có 2 vai trò (Khách + Shipper)',
    demoSC.status === 200 && demoSC.data.requiresRoleSelection === true && demoSC.data.roles?.length === 2,
    demoSC,
  );
}

async function main() {
  console.log(`\n▶ Gateway: ${BASE}\n`);

  console.log('Hạ tầng');
  const health = await call('GET', '/health');
  check('Tất cả service UP', health.status === 200, health.data);
  const notifSpec = await call('GET', '/docs/specs/notification-service');
  check('Swagger spec notification-service -> 200', notifSpec.status === 200 && !!notifSpec.data?.openapi, notifSpec);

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
  const regOtpCode = resolveOtp(email, sendOtp);
  check('Gửi OTP đăng ký -> 200', sendOtp.status === 200 && !!regOtpCode, sendOtp);
  const reg = await call('POST', '/api/auth/register', {
    body: { email, password: '123456', fullName: 'Test User', phone, address: testMapAddress, otp: regOtpCode },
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
  const forgotOtpCode = resolveOtp(email, forgotRes);
  check('Quên mật khẩu gửi OTP -> 200', forgotRes.status === 200 && !!forgotOtpCode, forgotRes);
  const resetRes = await call('POST', '/api/auth/reset-password', {
    body: { email, otp: forgotOtpCode, newPassword: 'newpassword123' },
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

  await multiRoleTests({ admin });
  await sagaTests({ owner, owner2, customer, admin });

  console.log(`\nKết quả: ${passed} passed, ${failed} failed\n`);
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
