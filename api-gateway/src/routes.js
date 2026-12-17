/**
 * Bảng định tuyến của API Gateway.
 * - prefix:  đường dẫn public mà client gọi
 * - service: tên service trong Consul
 * - rewrite: đường dẫn tương ứng bên trong service
 *
 * Lưu ý: các route /internal của service KHÔNG được khai báo ở đây,
 * nên client bên ngoài không thể gọi tới.
 */
const routes = [
  { prefix: '/api/auth', service: 'auth-service', rewrite: '/auth' },
  { prefix: '/api/users', service: 'auth-service', rewrite: '/users' },
  { prefix: '/api/maps', service: 'auth-service', rewrite: '/maps' },
  { prefix: '/api/restaurants', service: 'restaurant-service', rewrite: '/restaurants' },
  { prefix: '/api/menu-items', service: 'restaurant-service', rewrite: '/menu-items' },
  { prefix: '/api/orders', service: 'order-service', rewrite: '/orders' },
  { prefix: '/api/payments', service: 'payment-service', rewrite: '/payments' },
  { prefix: '/api/wallets', service: 'payment-service', rewrite: '/wallets' },
  { prefix: '/api/deliveries', service: 'delivery-service', rewrite: '/api/deliveries' },
  { prefix: '/api/notifications', service: 'notification-service', rewrite: '/api/notifications' },
];

/**
 * Các route không bắt buộc đăng nhập. Nếu client vẫn gửi token hợp lệ,
 * Gateway vẫn chuyển tiếp danh tính để service biết ai đang gọi.
 */
const publicRoutes = [
  { method: 'GET', pattern: /^\/api\/auth\/config\/?$/ },
  { method: 'GET', pattern: /^\/api\/maps\/(search|reverse)\/?$/ },
  {
    method: 'POST',
    pattern:
      /^\/api\/auth\/(login|select-role|register|register\/send-otp|register\/add-role|forgot-password|verify-reset-otp|reset-password|google|google\/complete)\/?$/,
  },
  { method: 'GET', pattern: /^\/api\/restaurants(\/(?!mine(?:\/|$))[^/]+(\/menu)?)?\/?$/ },
];

/** Danh sách service hiển thị trên Swagger tổng hợp & health dashboard. */
const services = [
  { name: 'auth-service', title: 'Auth Service' },
  { name: 'restaurant-service', title: 'Restaurant Service' },
  { name: 'order-service', title: 'Order Service' },
  { name: 'payment-service', title: 'Payment Service' },
  { name: 'delivery-service', title: 'Delivery Service' },
  { name: 'notification-service', title: 'Notification Service' },
];

module.exports = { routes, publicRoutes, services };
