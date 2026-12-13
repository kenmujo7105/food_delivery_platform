# 🍜 Food Delivery Platform

Đồ án cuối kỳ môn **Phát triển phần mềm hướng dịch vụ** — Hệ thống đặt đồ ăn trực tuyến xây dựng theo kiến trúc **Microservices**.

## Kiến trúc

```
                ┌──────────────┐
  Web Client ─▶ │ API Gateway  │ ─── JWT auth · rate limit · routing · Swagger tổng hợp
                └──────┬───────┘
                       │  service discovery (Consul)
      ┌────────────────┼──────────────────┬───────────────┐
      ▼                ▼                  ▼               ▼
 Auth Service   Restaurant Service   Order Service   Payment / Delivery / Notification
 (PostgreSQL)      (MongoDB)         (PostgreSQL)         (đang phát triển)
                                          │
                                          ▼
                                   RabbitMQ (event)
```

| Thành phần | Cổng | Công nghệ | Trạng thái |
|---|---|---|---|
| Web Client (`web/`) | 3000 (Docker) / 5173 (Dev) | React 19, TypeScript, Vite, Tailwind v4, Nginx | ✅ |
| API Gateway | 8080 | Express, http-proxy-middleware | ✅ |
| Auth Service | 3001 | Express, PostgreSQL, JWT | ✅ |
| Restaurant Service | 3002 | Express, MongoDB | ✅ |
| Order Service | 3003 | Express, PostgreSQL, RabbitMQ | ✅ |
| Payment Service | 3004 | Express, PostgreSQL, RabbitMQ | ✅ |
| Delivery Service | 3005 | Express, PostgreSQL, RabbitMQ | ✅ |
| Notification Service | 3006 | Express, RabbitMQ | ✅ |
| Consul UI | 8500 | Service Registry | ✅ |
| RabbitMQ UI | 15672 | Message Broker (guest/guest) | ✅ |

## Chạy hệ thống

Yêu cầu: Docker Desktop.

```bash
docker compose up -d --build
```

| Địa chỉ | Mô tả |
|---|---|
| http://localhost:3000 | Giao diện Web Client (Khách hàng, Chủ quán, Shipper, Admin) |
| http://localhost:8080/docs | Swagger tổng hợp tất cả service (qua Gateway) |
| http://localhost:8080/health | Trạng thái các service |
| http://localhost:8500 | Consul — xem service đã đăng ký |
| http://localhost:15672 | RabbitMQ Management |

### Tài khoản demo (mật khẩu `123456`)

| Email | Vai trò |
|---|---|
| admin@food.local | Quản trị viên |
| owner@food.local | Chủ quán (Phở, Cơm tấm, Bánh mì) |
| owner2@food.local | Chủ quán (Sushi, Pizza, Trà sữa) |
| customer@food.local | Khách hàng |
| shipper@food.local | Shipper |

### Thử nhanh bằng curl

```bash
# Đăng nhập lấy token
curl -X POST http://localhost:8080/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"customer@food.local","password":"123456"}'

# Danh sách nhà hàng (public)
curl "http://localhost:8080/api/restaurants?search=pho"

# Hồ sơ (cần token)
curl http://localhost:8080/api/users/me -H "Authorization: Bearer <TOKEN>"
```

### Kiểm thử tích hợp

```bash
node scripts/smoke-test.js
```

Script gọi toàn bộ API qua Gateway và kiểm tra cả các trường hợp lỗi: sai mật khẩu, thiếu token, sai quyền, giả mạo header, truy cập `/internal`.

## Chạy một service ở chế độ dev (không Docker)

```bash
docker compose up -d postgres mongo      # chỉ chạy CSDL
cd services/auth-service && npm install && npm run dev
```

Khi không có `CONSUL_URL`, service bỏ qua bước đăng ký và Gateway dùng URL dự phòng (`localhost:300x`).

## Cấu trúc thư mục

```
├── api-gateway/              # Cổng vào duy nhất của hệ thống
├── services/
│   ├── auth-service/         # Người dùng, xác thực, phân quyền
│   ├── restaurant-service/   # Nhà hàng, thực đơn, tìm kiếm
│   ├── order-service/        # Quản lý đơn hàng, điều phối Saga, máy trạng thái
│   ├── payment-service/      # Ví điện tử, thanh toán đơn hàng, bù trừ hoàn tiền
│   ├── delivery-service/     # Quản lý giao nhận, cập nhật trạng thái vận chuyển
│   └── notification-service/ # Nhận sự kiện RabbitMQ và lưu vết thông báo
├── infra/postgres/init.sql   # Tạo database riêng cho từng service
└── docker-compose.yml
```

Mỗi service có cấu trúc giống nhau:

```
src/
├── index.js          # Khởi động, đăng ký Consul, graceful shutdown
├── app.js            # Express app, /health, /docs, routes
├── config.js         # Đọc biến môi trường
├── openapi.yaml      # Đặc tả API
├── db/               # Kết nối, migration, seed
├── routes/           # *.routes.js + internal.routes.js (chỉ gọi nội bộ)
├── middleware/       # requireUser, requireRole, validate (zod)
└── lib/              # consul.js, errors.js
```

## Các kỹ thuật SOA đã áp dụng

- **API Gateway**: điểm vào duy nhất, xác thực JWT tập trung, rate limiting, request-id để truy vết log.
- **Service Discovery**: service tự đăng ký vào Consul kèm health check; Gateway tra Consul và cân bằng tải round-robin.
- **Database per service**: Auth dùng PostgreSQL, Restaurant dùng MongoDB (polyglot persistence).
- **Internal API**: các route `/internal/*` chỉ dùng giữa các service, Gateway không công khai.
- **Tài liệu hoá**: mỗi service tự mô tả bằng OpenAPI; Gateway gom thành một trang Swagger.

## Demo theo dõi vị trí Shipper & Giả lập lộ trình (`DEMO_MODE`)

Hệ thống hỗ trợ theo dõi vị trí thực của shipper trên bản đồ OpenStreetMap (Web & Mobile) theo lộ trình đường đi thật (OSRM, có fallback tự động nếu mất mạng):

| Biến môi trường (`delivery-service`) | Mặc định | Ý nghĩa |
|---|---|---|
| `DEMO_MODE` | `true` | Hiện nút **Giả lập di chuyển** trên giao diện Shipper (tắt khi đặt `false`). |
| `ENFORCE_GEOFENCE` | `false` | Đặt `true` khi thuyết trình để bắt buộc shipper phải tới trong phạm vi `GEOFENCE_METERS` mới được bấm **Giao thành công**. |
| `GEOFENCE_METERS` | `150` | Bán kính hợp lệ quanh vị trí khách hàng (mét). |
| `SIMULATE_TICK_MS` / `SIMULATE_STEPS` | `1000` / `20` | Mỗi 1 giây gửi 1 điểm tọa độ (~20 giây cho toàn chuyến đi, hỗ trợ chỉnh tốc độ 1×/2×/4×). |

### Kịch bản demo nhanh (2 tab trình duyệt hoặc Web + Mobile)
1. **Tab 1 (`customer@food.local`)**: đặt một đơn hàng và mở trang chi tiết đơn.
2. **Tab Chủ quán (`owner@food.local`)**: xác nhận đơn (`confirmed` → `preparing` → `ready_for_pickup`).
3. **Tab 2 (`shipper@food.local`)**: nhận đơn → bấm **Đã lấy món · Bắt đầu giao** → bấm **Giả lập di chuyển** (hoặc **Bật GPS thật**).
4. **Quan sát Tab 1**: icon xe máy 🛵 chạy mượt theo đúng con đường thật từ Quán → Khách kèm ETA, quãng đường còn lại và cảnh báo sắp tới nơi (< 300m).
5. Khi xe chạy tới điểm cuối → bấm **Giao thành công** để Saga hoàn tất đơn hàng.
