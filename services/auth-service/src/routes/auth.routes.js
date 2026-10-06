const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const config = require('../config');
const users = require('../repositories/user.repository');
const { validate } = require('../middleware');
const { conflict, unauthorized, forbidden } = require('../lib/errors');

const router = express.Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(100),
  fullName: z.string().min(2).max(255),
  phone: z.string().regex(/^[0-9+]{9,15}$/).optional(),
  address: z.string().max(500).optional(),
  // Admin không được tự đăng ký
  role: z.enum(['customer', 'restaurant_owner', 'shipper']).default('customer'),
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

function signToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, email: user.email, name: user.full_name },
    config.jwtSecret,
    { expiresIn: config.jwtExpiresIn },
  );
}

router.post('/register', validate(registerSchema), async (req, res) => {
  const data = req.validated;
  if (await users.findByEmail(data.email)) throw conflict('Email already registered');

  const passwordHash = await bcrypt.hash(data.password, 10);
  const user = await users.create({ ...data, passwordHash });
  res.status(201).json({ accessToken: signToken(user), user: users.toUser(user) });
});

router.post('/login', validate(loginSchema), async (req, res) => {
  const { email, password } = req.validated;
  const user = await users.findByEmail(email);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw unauthorized('Invalid email or password');
  }
  if (!user.is_active) throw forbidden('Account is disabled');
  res.json({ accessToken: signToken(user), user: users.toUser(user) });
});

module.exports = router;
