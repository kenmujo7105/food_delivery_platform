import type { UserRole } from '@/types/api';

export interface DemoAccount {
  label: string;
  description: string;
  email: string;
  password: string;
  role: UserRole;
  badge: string;
}

export const DEMO_ACCOUNTS: DemoAccount[] = [
  {
    label: 'Khách hàng',
    description: 'Tìm quán, đặt món, ví điện tử & theo dõi Saga',
    email: 'customer@food.local',
    password: '123456',
    role: 'customer',
    badge: 'Customer',
  },
  {
    label: 'Chủ quán 1',
    description: 'Phở Hà Nội, Cơm Tấm, Bánh Mì Cô Ba',
    email: 'owner@food.local',
    password: '123456',
    role: 'restaurant_owner',
    badge: 'Owner 1',
  },
  {
    label: 'Chủ quán 2',
    description: 'Sushi Tokyo, Pizza Napoli, Trà Sữa Mây',
    email: 'owner2@food.local',
    password: '123456',
    role: 'restaurant_owner',
    badge: 'Owner 2',
  },
  {
    label: 'Shipper',
    description: 'Nhận đơn, lấy món, giao hàng & thu COD',
    email: 'shipper@food.local',
    password: '123456',
    role: 'shipper',
    badge: 'Shipper',
  },
  {
    label: 'Khách + Chủ quán (2 vai trò)',
    description: '1 email sở hữu đồng thời Khách hàng & Chủ quán',
    email: 'owner-customer@food.local',
    password: '123456',
    role: 'customer',
    badge: '2 Roles',
  },
  {
    label: 'Khách + Shipper (2 vai trò)',
    description: '1 email sở hữu đồng thời Khách hàng & Shipper',
    email: 'shipper-customer@food.local',
    password: '123456',
    role: 'customer',
    badge: '2 Roles',
  },
  {
    label: 'Quản trị viên',
    description: 'Health Microservices, duyệt quán, user & Saga Events',
    email: 'admin@food.local',
    password: '123456',
    role: 'admin',
    badge: 'Admin',
  },
];
