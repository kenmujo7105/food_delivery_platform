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
  { prefix: '/api/restaurants', service: 'restaurant-service', rewrite: '/restaurants' },
  { prefix: '/api/menu-items', service: 'restaurant-service', rewrite: '/menu-items' },
];

/**
 * Các route không bắt buộc đăng nhập. Nếu client vẫn gửi token hợp lệ,
 * Gateway vẫn chuyển tiếp danh tính để service biết ai đang gọi.
 */
const publicRoutes = [
  { method: 'POST', pattern: /^\/api\/auth\/(login|register)\/?$/ },
  { method: 'GET', pattern: /^\/api\/restaurants(\/[^/]+(\/menu)?)?\/?$/ },
];

/** Danh sách service hiển thị trên Swagger tổng hợp & health dashboard. */
const services = [
  { name: 'auth-service', title: 'Auth Service' },
  { name: 'restaurant-service', title: 'Restaurant Service' },
];

module.exports = { routes, publicRoutes, services };
