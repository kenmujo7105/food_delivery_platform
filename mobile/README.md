# 📱 Food Delivery Mobile App (Expo + React Native)

Ứng dụng di động (Android & iOS) kết nối trực tiếp vào hệ thống Microservices `Food Delivery Platform` thông qua **API Gateway (`:8080`)**.

## 1. Chạy nhanh trên điện thoại thật (Expo Go)

### Bước 1: Đảm bảo Backend đang chạy
Tại thư mục gốc của project (`d:\Food Delivery Platform`):
```bash
docker compose up -d --build
```

### Bước 2: Mở cổng 8080 trên Windows Firewall (chỉ cần chạy 1 lần với PowerShell Run as Administrator)
```powershell
New-NetFirewallRule -DisplayName "Food Delivery Gateway 8080" -Direction Inbound -Protocol TCP -LocalPort 8080 -Action Allow -Profile Private
```
> Kiểm tra bằng trình duyệt trên điện thoại (cùng Wi-Fi với máy tính): mở `http://192.168.1.95:8080/health`. Nếu thấy `"gateway": "UP"` là kết nối thành công.

### Bước 3: Khởi động Expo và quét QR trên điện thoại
1. Cài ứng dụng **Expo Go** trên điện thoại (Google Play hoặc App Store).
2. Mở terminal trong thư mục `mobile/`:
```bash
cd mobile
npm start
```
3. Mở **Expo Go** (Android) hoặc **Camera** (iOS) quét mã QR hiển thị trên terminal.

> **Mẹo nếu Wi-Fi chặn các thiết bị LAN nhìn thấy nhau**: chạy `npx expo start --tunnel` để mở Expo qua tunnel. Nếu cần đổi địa chỉ API Gateway (khi IP máy tính đổi hoặc dùng ngrok/Cloudflare Tunnel), nhấn nút **"Cấu hình"** ngay trên màn hình Đăng nhập hoặc trong tab **Tài khoản**.

## 2. Tài khoản Demo tích hợp sẵn (mật khẩu `123456`)

App có sẵn nút **Đăng nhập nhanh** và **Chuyển nhanh vai trò** trong tab Tài khoản:
- **Khách hàng**: `customer@food.local` — Tìm quán, đặt món (Ví / COD), nạp ví, theo dõi Saga tự động, huỷ đơn & hoàn tiền.
- **Chủ quán 1**: `owner@food.local` (Phở, Cơm tấm, Bánh mì) & **Chủ quán 2**: `owner2@food.local` (Sushi, Pizza, Trà sữa) — Nhận/chuyển trạng thái đơn, đóng/mở quán, bật/tắt & thêm món.
- **Shipper**: `shipper@food.local` — Nhận đơn, cập nhật đang giao & giao thành công (tự động đồng bộ trạng thái đơn và thu tiền COD qua RabbitMQ Saga).

## 3. Đóng gói file cài đặt `.apk` (Android)
```bash
npx eas login
npx eas build -p android --profile preview
```
