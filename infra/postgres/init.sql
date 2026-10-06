-- Database-per-service: mỗi service sở hữu một database riêng.
-- Dùng chung một container PostgreSQL để tiết kiệm tài nguyên máy dev.
CREATE DATABASE auth_db;
CREATE DATABASE order_db;
CREATE DATABASE payment_db;
CREATE DATABASE delivery_db;
